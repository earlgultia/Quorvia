-- Step 36: keep one active Supabase Auth session per account.
-- Run after step 2 and step 4. App clients must reload after applying this script.

create table if not exists public.active_user_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  device_label text not null default 'Browser',
  updated_at timestamptz not null default now(),
  constraint active_user_sessions_device_label_check check (length(device_label) between 1 and 120)
);

alter table public.active_user_sessions enable row level security;
revoke all on public.active_user_sessions from anon, authenticated;
grant select on public.active_user_sessions to authenticated;
drop policy if exists active_user_sessions_read_own on public.active_user_sessions;
create policy active_user_sessions_read_own on public.active_user_sessions
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.is_current_user_session()
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid()); current_session uuid;
begin
  if caller is null then return false; end if;
  begin current_session := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  exception when others then return false; end;
  if current_session is null then return false; end if;
  return exists (select 1 from public.active_user_sessions s where s.user_id = caller and s.session_id = current_session);
end;
$$;

create or replace function public.claim_user_session(target_device_label text default 'Browser')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid()); current_session uuid; label_value text := left(trim(coalesce(target_device_label, 'Browser')), 120);
begin
  if caller is null then raise exception 'Sign in before registering this device.' using errcode = '42501'; end if;
  current_session := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  if current_session is null then raise exception 'This Supabase Auth session does not have a session ID.' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles p where p.id = caller and p.is_active) then
    raise exception 'An active account is required.' using errcode = '42501';
  end if;
  insert into public.active_user_sessions(user_id, session_id, device_label, updated_at)
  values (caller, current_session, coalesce(nullif(label_value, ''), 'Browser'), now())
  on conflict (user_id) do update set session_id = excluded.session_id,
    device_label = excluded.device_label, updated_at = excluded.updated_at;
  return current_session;
end;
$$;

revoke all on function public.is_current_user_session() from public, anon;
revoke all on function public.claim_user_session(text) from public, anon;
grant execute on function public.is_current_user_session() to authenticated;
grant execute on function public.claim_user_session(text) to authenticated;

create or replace function public.is_active_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_current_user_session() and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'super_admin' and p.is_active
  )
$$;

create or replace function public.is_active_teacher_of(target_class uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_current_user_session() and exists (
    select 1 from public.classes c join public.profiles p on p.id = c.teacher_id
    where c.id = target_class and c.teacher_id = (select auth.uid()) and p.role = 'teacher' and p.is_active
  )
$$;

create or replace function public.is_enrolled_student(target_class uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_current_user_session() and exists (
    select 1 from public.class_enrollments e join public.profiles p on p.id = e.student_id
    where e.class_id = target_class and e.student_id = (select auth.uid()) and e.status = 'enrolled' and p.role = 'student' and p.is_active
  )
$$;

revoke all on function public.is_active_admin() from public, anon;
revoke all on function public.is_active_teacher_of(uuid) from public, anon;
revoke all on function public.is_enrolled_student(uuid) from public, anon;
grant execute on function public.is_active_admin() to authenticated;
grant execute on function public.is_active_teacher_of(uuid) to authenticated;
grant execute on function public.is_enrolled_student(uuid) to authenticated;

-- A restrictive guard applies in addition to each table's existing role/ownership policy.
-- The active-session table is intentionally excluded so a replaced device can receive its
-- change event and sign itself out. The periodic RPC check remains the fallback if Realtime
-- is disconnected or suspended by the browser.
do $$
declare item record;
begin
  for item in
    select t.tablename from pg_tables t
    join pg_class c on c.relname = t.tablename
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = t.schemaname
    where t.schemaname = 'public' and c.relrowsecurity
      and t.tablename <> 'active_user_sessions'
  loop
    execute format('drop policy if exists active_session_guard on public.%I', item.tablename);
    execute format(
      'create policy active_session_guard on public.%I as restrictive for all to authenticated using (public.is_current_user_session()) with check (public.is_current_user_session())',
      item.tablename
    );
  end loop;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
       and schemaname = 'public' and tablename = 'active_user_sessions') then
    alter publication supabase_realtime add table public.active_user_sessions;
  end if;
end;
$$;
