-- Step 30: private student attendance history for a class.
-- Run after steps 19 and 20.

create or replace function public.get_student_class_attendance_history(
  target_class uuid,
  from_date date default null,
  through_date date default null
)
returns table (
  session_id uuid,
  session_title text,
  session_started_at timestamptz,
  attendance_status text,
  checked_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare caller uuid := (select auth.uid());
begin
  if caller is null or not exists (
    select 1 from public.profiles p
    where p.id = caller and p.role = 'student'::public.app_role and p.is_active
  ) or not public.is_enrolled_student(target_class) then
    raise exception 'Only an active student enrolled in this class can view their attendance history.' using errcode = '42501';
  end if;
  if from_date is not null and through_date is not null and through_date < from_date then
    raise exception 'The report end date must be on or after its start date.' using errcode = '22023';
  end if;

  return query
  select s.id, s.title, s.starts_at,
    case when r.session_id is null then 'absent' else 'present' end,
    r.checked_in_at
  from public.attendance_sessions s
  join public.class_enrollments e on e.class_id = s.class_id and e.student_id = caller
    and e.status = 'enrolled' and e.enrolled_at is not null and e.enrolled_at <= s.starts_at
  left join public.attendance_records r on r.session_id = s.id and r.student_id = caller
  where s.class_id = target_class
    and (s.ended_at is not null or s.expires_at <= now())
    and (from_date is null or s.starts_at::date >= from_date)
    and (through_date is null or s.starts_at::date <= through_date)
  order by s.starts_at desc;
end;
$$;

revoke all on function public.get_student_class_attendance_history(uuid,date,date) from public, anon;
grant execute on function public.get_student_class_attendance_history(uuid,date,date) to authenticated;
