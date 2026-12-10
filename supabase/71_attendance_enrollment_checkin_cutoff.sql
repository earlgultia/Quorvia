-- Step 71: require enrollment to predate the attendance session before allowing check-in.
-- Run after steps 19 and 37. This aligns check-in with history and result notifications.

create or replace function public.check_in_attendance(target_session uuid, entered_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  session_row public.attendance_sessions%rowtype;
  failures integer;
  request_time timestamptz := clock_timestamp();
begin
  if caller is null then
    raise exception 'Sign in with your student account to check in.' using errcode = '28000';
  end if;

  select * into session_row
  from public.attendance_sessions
  where id = target_session
  for update;

  if not found or session_row.ended_at is not null
     or request_time < session_row.starts_at or request_time >= session_row.expires_at then
    return jsonb_build_object('success', false, 'message', 'This attendance session is closed.');
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = caller and p.role = 'student'::public.app_role and p.is_active
  ) or not public.is_enrolled_student(session_row.class_id) or not exists (
    select 1 from public.class_enrollments e
    where e.class_id = session_row.class_id and e.student_id = caller
      and e.status = 'enrolled' and e.enrolled_at is not null
      and e.enrolled_at <= session_row.starts_at
  ) then
    raise exception 'Only active students enrolled when this session started can check in.' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.attendance_records r
    where r.session_id = session_row.id and r.student_id = caller
  ) then
    return jsonb_build_object('success', true, 'already_checked_in', true, 'message', 'You are already checked in.');
  end if;

  select count(*) into failures
  from public.attendance_checkin_failures f
  where f.session_id = session_row.id and f.student_id = caller
    and f.attempted_at > request_time - interval '5 minutes';
  if failures >= 10 then
    return jsonb_build_object('success', false, 'message', 'Too many attempts. Ask your teacher for help.');
  end if;

  if entered_code is null or entered_code !~ '^[0-9]{6}$'
     or (entered_code <> public.attendance_totp(session_row.secret, request_time)
       and entered_code <> public.attendance_totp(session_row.secret, request_time - interval '30 seconds')) then
    insert into public.attendance_checkin_failures(session_id, student_id, attempted_at)
    values (session_row.id, caller, request_time);
    return jsonb_build_object('success', false, 'message', 'That code is incorrect or has expired. Check the current code and try again.');
  end if;

  insert into public.attendance_records(session_id, student_id, checked_in_at)
  values (session_row.id, caller, request_time)
  on conflict (session_id, student_id) do nothing;

  return jsonb_build_object('success', true, 'already_checked_in', false,
    'checked_in_at', request_time, 'message', 'You are checked in.');
end;
$$;

revoke all on function public.check_in_attendance(uuid, text) from public, anon;
grant execute on function public.check_in_attendance(uuid, text) to authenticated;
