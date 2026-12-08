-- Step 49: allow students to retry a declined class request with its enrollment code.
-- Give each new request cycle a distinct notification key so future decisions alert again.
-- Run after steps 38 and 47.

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
  next_status text;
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

  select c.* into target
  from public.classes c
  where upper(c.enrollment_code) = upper(trim(class_code))
    and c.is_active and c.archived_at is null;
  if not found then
    raise exception 'That class code is invalid or inactive.' using errcode = '22023';
  end if;

  select e.* into existing
  from public.class_enrollments e
  where e.class_id = target.id and e.student_id = caller_id
  for update;

  next_status := case when target.enrollment_requires_approval then 'pending' else 'enrolled' end;
  if found then
    if existing.status in ('removed', 'rejected') then
      update public.class_enrollments
      set status = next_status,
          requested_at = now(),
          enrolled_at = case when next_status = 'enrolled' then now() else null end
      where id = existing.id;
      return query select target.id, next_status;
      return;
    end if;

    return query select target.id, existing.status;
    return;
  end if;

  insert into public.class_enrollments (class_id, student_id, status, enrolled_at)
  values (target.id, caller_id, next_status, case when next_status = 'enrolled' then now() else null end);
  return query select target.id, next_status;
end;
$$;
revoke all on function public.join_class_with_code(text) from public, anon;
grant execute on function public.join_class_with_code(text) to authenticated;

create or replace function public.notify_student_enrollment_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare class_name text;
begin
  if old.status <> 'pending' or new.status not in ('enrolled', 'rejected') then
    return new;
  end if;

  select c.name into class_name
  from public.classes c
  where c.id = new.class_id;

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  values (
    new.student_id,
    new.class_id,
    'enrollment',
    case when new.status = 'enrolled' then 'Class enrollment approved' else 'Class enrollment declined' end,
    case when new.status = 'enrolled'
      then 'Your request to join ' || coalesce(class_name, 'the class') || ' was approved.'
      else 'Your request to join ' || coalesce(class_name, 'the class') || ' was declined.'
    end,
    'enrollment:' || new.id::text || ':' || new.status || ':' || extract(epoch from new.requested_at)::text
  )
  on conflict (recipient_id, event_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_student_enrollment_review() from public, anon, authenticated;
