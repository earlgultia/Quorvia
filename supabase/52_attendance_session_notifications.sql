-- Step 52: notify enrolled students when their teacher opens an attendance session.
-- Run after steps 19 and 26.

create or replace function public.notify_students_attendance_open()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify_class_students(
    new.class_id,
    'announcement',
    'Attendance is open: ' || new.title,
    'Your teacher opened a check-in session. Open your class Attendance tab to check in.',
    'attendance-session:' || new.id::text
  );
  return new;
end;
$$;
revoke all on function public.notify_students_attendance_open() from public, anon, authenticated;

drop trigger if exists attendance_session_notify_students on public.attendance_sessions;
create trigger attendance_session_notify_students
  after insert on public.attendance_sessions
  for each row execute function public.notify_students_attendance_open();
