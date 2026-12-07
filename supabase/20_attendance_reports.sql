-- Step 20: teacher attendance reports with historical present/absent status.
-- Run after step 19.

create or replace function public.get_class_attendance_report(
  target_class uuid,
  from_date date default null,
  through_date date default null
)
returns table (
  session_id uuid,
  session_title text,
  session_started_at timestamptz,
  student_id uuid,
  student_number text,
  first_name text,
  middle_name text,
  last_name text,
  attendance_status text,
  checked_in_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class)) then
    raise exception 'Only the assigned teacher or an active administrator can view attendance reports.' using errcode = '42501';
  end if;
  if from_date is not null and through_date is not null and through_date < from_date then
    raise exception 'The report end date must be on or after its start date.' using errcode = '22023';
  end if;

  return query
  select s.id, s.title, s.starts_at, p.id, p.student_number, p.first_name, p.middle_name, p.last_name,
    case when r.id is null then 'absent' else 'present' end, r.checked_in_at
  from public.attendance_sessions s
  join public.class_enrollments e on e.class_id = s.class_id and e.enrolled_at is not null and e.enrolled_at <= s.starts_at
    and e.status in ('enrolled', 'removed')
  join public.profiles p on p.id = e.student_id and p.role = 'student'
  left join public.attendance_records r on r.session_id = s.id and r.student_id = p.id
  where s.class_id = target_class
    and (s.ended_at is not null or s.expires_at <= now())
    and (from_date is null or s.starts_at::date >= from_date)
    and (through_date is null or s.starts_at::date <= through_date)
  order by s.starts_at desc, p.last_name, p.first_name;
end;
$$;

revoke all on function public.get_class_attendance_report(uuid,date,date) from public;
grant execute on function public.get_class_attendance_report(uuid,date,date) to authenticated;
