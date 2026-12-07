-- Step 19: rotating, time-limited class attendance sessions.
-- Run after the previous numbered SQL steps.

create table if not exists public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null check (length(trim(title)) between 1 and 120),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz,
  secret bytea not null,
  created_at timestamptz not null default now(),
  check (expires_at > starts_at)
);
create index if not exists attendance_sessions_class_recent_idx on public.attendance_sessions(class_id, created_at desc);

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.attendance_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete restrict,
  checked_in_at timestamptz not null default now(),
  unique (session_id, student_id)
);
create index if not exists attendance_records_session_idx on public.attendance_records(session_id, checked_in_at);

create table if not exists public.attendance_checkin_failures (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.attendance_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists attendance_checkin_failures_rate_idx on public.attendance_checkin_failures(student_id, session_id, attempted_at desc);

alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.attendance_checkin_failures enable row level security;
revoke all on public.attendance_sessions, public.attendance_records, public.attendance_checkin_failures from anon, authenticated;

create or replace function public.attendance_totp(secret_value bytea, at_time timestamptz default clock_timestamp())
returns text language plpgsql stable security definer set search_path = ''
as $$
declare digest_value bytea; offset_value integer; binary_value bigint;
begin
  digest_value := extensions.hmac(int8send(floor(extract(epoch from at_time) / 30)::bigint), secret_value, 'sha256');
  offset_value := get_byte(digest_value, 31) & 15;
  binary_value := (get_byte(digest_value, offset_value) & 127)::bigint * 16777216
    + get_byte(digest_value, offset_value + 1)::bigint * 65536
    + get_byte(digest_value, offset_value + 2)::bigint * 256
    + get_byte(digest_value, offset_value + 3)::bigint;
  return lpad((binary_value % 1000000)::text, 6, '0');
end;
$$;

create or replace function public.start_attendance_session(target_class uuid, session_title text, duration_minutes integer default 15)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare session_row public.attendance_sessions%rowtype; request_time timestamptz := clock_timestamp();
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class)) then raise exception 'Only the assigned teacher or an active administrator can start attendance.' using errcode = '42501'; end if;
  if not exists (select 1 from public.classes c where c.id = target_class and c.is_active and c.archived_at is null) then
    raise exception 'Attendance cannot be started for an archived class.' using errcode = '23514';
  end if;
  if length(trim(coalesce(session_title, ''))) not between 1 and 120 or duration_minutes is null or duration_minutes not between 1 and 180 then
    raise exception 'Enter a session title and a duration from 1 to 180 minutes.' using errcode = '22023';
  end if;
  insert into public.attendance_sessions(class_id, created_by, title, starts_at, expires_at, secret)
  values (target_class, (select auth.uid()), trim(session_title), request_time,
    request_time + make_interval(mins => duration_minutes), extensions.gen_random_bytes(32))
  returning * into session_row;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'attendance_session_started', 'attendance_session', session_row.id,
    jsonb_build_object('class_id', target_class, 'title', session_row.title, 'expires_at', session_row.expires_at));
  return jsonb_build_object('id', session_row.id, 'title', session_row.title,
    'current_code', public.attendance_totp(session_row.secret, request_time), 'starts_at', session_row.starts_at,
    'expires_at', session_row.expires_at);
end;
$$;

create or replace function public.get_class_attendance(target_class uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid()); can_manage boolean;
begin
  can_manage := public.is_active_admin() or public.is_active_teacher_of(target_class);
  if caller is null or (not can_manage and not public.is_enrolled_student(target_class)) then
    raise exception 'You are not authorized to view attendance for this class.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'title', s.title, 'starts_at', s.starts_at, 'expires_at', s.expires_at,
      'ended_at', s.ended_at, 'created_at', s.created_at,
      'current_code', case when can_manage and s.ended_at is null and s.starts_at <= clock_timestamp() and s.expires_at > clock_timestamp()
        then public.attendance_totp(s.secret, clock_timestamp()) else null end,
      'my_checked_in_at', (select r.checked_in_at from public.attendance_records r where r.session_id = s.id and r.student_id = caller),
      'present_count', (select count(*) from public.attendance_records r where r.session_id = s.id),
      'attendees', case when can_manage then coalesce((
        select jsonb_agg(jsonb_build_object('student_id', p.id, 'first_name', p.first_name,
          'middle_name', p.middle_name, 'last_name', p.last_name, 'student_number', p.student_number,
          'checked_in_at', r.checked_in_at) order by p.last_name, p.first_name)
        from public.attendance_records r join public.profiles p on p.id = r.student_id where r.session_id = s.id
      ), '[]'::jsonb) else '[]'::jsonb end
    ) order by s.created_at desc)
    from public.attendance_sessions s where s.class_id = target_class
  ), '[]'::jsonb);
end;
$$;

create or replace function public.check_in_attendance(target_session uuid, entered_code text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid()); session_row public.attendance_sessions%rowtype; failures integer; request_time timestamptz := clock_timestamp();
begin
  if caller is null then raise exception 'Sign in with your student account to check in.' using errcode = '28000'; end if;
  select * into session_row from public.attendance_sessions where id = target_session for update;
  if not found or session_row.ended_at is not null or request_time < session_row.starts_at or request_time >= session_row.expires_at then
    return jsonb_build_object('success', false, 'message', 'This attendance session is closed.');
  end if;
  if not exists (select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(session_row.class_id) then raise exception 'Only active students enrolled in this class can check in.' using errcode = '42501'; end if;
  if exists (select 1 from public.attendance_records r where r.session_id = session_row.id and r.student_id = caller) then
    return jsonb_build_object('success', true, 'already_checked_in', true, 'message', 'You are already checked in.');
  end if;
  select count(*) into failures from public.attendance_checkin_failures f
  where f.session_id = session_row.id and f.student_id = caller and f.attempted_at > request_time - interval '5 minutes';
  if failures >= 10 then return jsonb_build_object('success', false, 'message', 'Too many attempts. Ask your teacher for help.'); end if;
  if entered_code is null or entered_code !~ '^[0-9]{6}$'
     or (entered_code <> public.attendance_totp(session_row.secret, request_time)
       and entered_code <> public.attendance_totp(session_row.secret, request_time - interval '30 seconds')) then
    insert into public.attendance_checkin_failures(session_id, student_id, attempted_at) values (session_row.id, caller, request_time);
    return jsonb_build_object('success', false, 'message', 'That code is incorrect or has expired. Check the current code and try again.');
  end if;
  insert into public.attendance_records(session_id, student_id, checked_in_at) values (session_row.id, caller, request_time)
  on conflict (session_id, student_id) do nothing;
  return jsonb_build_object('success', true, 'already_checked_in', false, 'checked_in_at', request_time,
    'message', 'You are checked in.');
end;
$$;

create or replace function public.end_attendance_session(target_session uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare session_class uuid;
begin
  select class_id into session_class from public.attendance_sessions where id = target_session for update;
  if not found or not (public.is_active_admin() or public.is_active_teacher_of(session_class)) then
    raise exception 'Only the assigned teacher or an active administrator can end this session.' using errcode = '42501';
  end if;
  update public.attendance_sessions set ended_at = clock_timestamp() where id = target_session and ended_at is null;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'attendance_session_ended', 'attendance_session', target_session, jsonb_build_object('class_id', session_class));
end;
$$;

revoke all on function public.attendance_totp(bytea,timestamptz) from public;
revoke all on function public.start_attendance_session(uuid,text,integer) from public;
revoke all on function public.get_class_attendance(uuid) from public;
revoke all on function public.check_in_attendance(uuid,text) from public;
revoke all on function public.end_attendance_session(uuid) from public;
grant execute on function public.start_attendance_session(uuid,text,integer) to authenticated;
grant execute on function public.get_class_attendance(uuid) to authenticated;
grant execute on function public.check_in_attendance(uuid,text) to authenticated;
grant execute on function public.end_attendance_session(uuid) to authenticated;
