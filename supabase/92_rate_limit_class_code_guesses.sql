-- Step 92: throttle repeated invalid class-code guesses per student account.
-- Apply after steps 2, 3, 5, 9, 38, and 49.

begin;

create table if not exists public.class_code_join_limits (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 8),
  blocked_until timestamptz
);

alter table public.class_code_join_limits enable row level security;
revoke all on public.class_code_join_limits from public, anon, authenticated;

create or replace function public.join_class_with_code(class_code text)
returns table(joined_class_id uuid, enrollment_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  caller_role public.app_role;
  target public.classes%rowtype;
  existing public.class_enrollments%rowtype;
  limit_row public.class_code_join_limits%rowtype;
  next_status text;
  next_failures smallint;
  next_blocked_until timestamptz;
  request_time timestamptz := clock_timestamp();
begin
  if caller_id is null then
    raise exception 'Sign in to join a class.' using errcode = '28000';
  end if;

  select p.role into caller_role
  from public.profiles p
  where p.id = caller_id and p.is_active;
  if caller_role is distinct from 'student'::public.app_role then
    raise exception 'Only active student accounts can join classes.' using errcode = '42501';
  end if;

  insert into public.class_code_join_limits(student_id)
  values (caller_id)
  on conflict (student_id) do nothing;

  select l.* into limit_row
  from public.class_code_join_limits l
  where l.student_id = caller_id
  for update;

  if limit_row.blocked_until > request_time then
    return query select null::uuid, 'rate_limited'::text;
    return;
  end if;

  if limit_row.window_started_at <= request_time - interval '15 minutes' then
    update public.class_code_join_limits l
    set window_started_at = request_time, failed_attempts = 0, blocked_until = null
    where l.student_id = caller_id
    returning l.* into limit_row;
  end if;

  select c.* into target
  from public.classes c
  where upper(c.enrollment_code) = upper(trim(coalesce(class_code, '')))
    and c.is_active and c.archived_at is null;

  if not found then
    next_failures := least(limit_row.failed_attempts + 1, 8)::smallint;
    next_blocked_until := case when next_failures >= 8 then request_time + interval '15 minutes' else null end;
    update public.class_code_join_limits l
    set failed_attempts = next_failures, blocked_until = next_blocked_until
    where l.student_id = caller_id;
    return query select null::uuid,
      case when next_failures >= 8 then 'rate_limited'::text else 'invalid_code'::text end;
    return;
  end if;

  update public.class_code_join_limits l
  set window_started_at = request_time, failed_attempts = 0, blocked_until = null
  where l.student_id = caller_id;

  select e.* into existing
  from public.class_enrollments e
  where e.class_id = target.id and e.student_id = caller_id
  for update;

  next_status := case when target.enrollment_requires_approval then 'pending' else 'enrolled' end;
  if found then
    if existing.status in ('removed', 'rejected') then
      update public.class_enrollments
      set status = next_status,
          requested_at = request_time,
          enrolled_at = case when next_status = 'enrolled' then request_time else null end
      where id = existing.id;
      return query select target.id, next_status;
      return;
    end if;

    return query select target.id, existing.status;
    return;
  end if;

  insert into public.class_enrollments (class_id, student_id, status, enrolled_at)
  values (target.id, caller_id, next_status, case when next_status = 'enrolled' then request_time else null end);
  return query select target.id, next_status;
end;
$$;

revoke all on function public.join_class_with_code(text) from public, anon;
grant execute on function public.join_class_with_code(text) to authenticated;

commit;
