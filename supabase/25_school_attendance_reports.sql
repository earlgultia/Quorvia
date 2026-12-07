-- Step 25: admin-only attendance report across the school.
-- Run after step 24 in the Supabase SQL Editor.

create or replace function public.get_school_attendance_report(
  from_date date default null,
  through_date date default null
)
returns table (
  class_id uuid,
  class_name text,
  class_section text,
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
  if not public.is_active_admin() then
    raise exception 'Super admin access is required to view school attendance reports.' using errcode = '42501';
  end if;
  if from_date is not null and through_date is not null and through_date < from_date then
    raise exception 'The report end date must be on or after its start date.' using errcode = '22023';
  end if;

  return query
  select c.id, c.name, c.section, s.id, s.title, s.starts_at, p.id, p.student_number,
    p.first_name, p.middle_name, p.last_name,
    case when r.id is null then 'absent' else 'present' end,
    r.checked_in_at
  from public.attendance_sessions s
  join public.classes c on c.id = s.class_id
  join public.class_enrollments e on e.class_id = s.class_id and e.enrolled_at is not null
    and e.enrolled_at <= s.starts_at and e.status in ('enrolled', 'removed')
  join public.profiles p on p.id = e.student_id and p.role = 'student'
  left join public.attendance_records r on r.session_id = s.id and r.student_id = p.id
  where (s.ended_at is not null or s.expires_at <= now())
    and (from_date is null or s.starts_at::date >= from_date)
    and (through_date is null or s.starts_at::date <= through_date)
  order by c.name, s.starts_at desc, p.last_name, p.first_name;
end;
$$;

revoke all on function public.get_school_attendance_report(date,date) from public, anon;
grant execute on function public.get_school_attendance_report(date,date) to authenticated;
