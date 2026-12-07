-- Step 31: private, all-class attendance totals for the signed-in student dashboard.
-- Run after steps 19 and 30.

create or replace function public.get_student_attendance_summary()
returns table (
  classes_with_sessions bigint,
  completed_sessions bigint,
  present_count bigint,
  absent_count bigint,
  attendance_rate numeric,
  latest_session_at timestamptz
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
  ) then
    raise exception 'An active student account is required to view attendance totals.' using errcode = '42501';
  end if;

  return query
  with student_sessions as (
    select s.id as session_id, s.class_id, s.starts_at,
      (r.session_id is not null) as is_present
    from public.class_enrollments e
    join public.attendance_sessions s on s.class_id = e.class_id
      and e.enrolled_at is not null and e.enrolled_at <= s.starts_at
    left join public.attendance_records r on r.session_id = s.id and r.student_id = caller
    where e.student_id = caller and e.status = 'enrolled'
      and (s.ended_at is not null or s.expires_at <= now())
  )
  select count(distinct ss.class_id), count(*),
    count(*) filter (where ss.is_present), count(*) filter (where not ss.is_present),
    case when count(*) = 0 then null
      else round(count(*) filter (where ss.is_present)::numeric * 100 / count(*), 1) end,
    max(ss.starts_at)
  from student_sessions ss;
end;
$$;

revoke all on function public.get_student_attendance_summary() from public, anon;
grant execute on function public.get_student_attendance_summary() to authenticated;
