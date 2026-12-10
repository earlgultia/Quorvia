-- Step 69: do not mark students absent for sessions that started before they enrolled.
-- Run after steps 19, 26, and 66.

create or replace function public.notify_students_attendance_results()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.ended_at is not null or new.ended_at is null then
    return new;
  end if;

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  select e.student_id,
    new.class_id,
    'announcement',
    left('Attendance result: ' || new.title, 180),
    case when exists (
      select 1 from public.attendance_records r
      where r.session_id = new.id and r.student_id = e.student_id
    ) then 'You were marked present for this attendance session.'
      else 'You were marked absent for this attendance session.'
    end,
    'attendance-result:' || new.id::text || ':' || e.student_id::text
  from public.class_enrollments e
  join public.profiles p on p.id = e.student_id and p.is_active
  where e.class_id = new.class_id and e.status = 'enrolled'
    and e.enrolled_at <= new.starts_at
  on conflict (recipient_id, event_key) do nothing;

  return new;
end;
$$;

revoke all on function public.notify_students_attendance_results() from public, anon, authenticated;
