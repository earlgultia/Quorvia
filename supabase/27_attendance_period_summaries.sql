-- Step 27: attendance totals by configured academic grading period.
-- Run after steps 19 and 20.

create or replace function public.get_class_attendance_period_summary(target_class uuid)
returns table (
  grading_period_id uuid,
  grading_period_name text,
  grading_period_sequence integer,
  semester_name text,
  academic_year_name text,
  starts_on date,
  ends_on date,
  completed_sessions bigint,
  present_count bigint,
  absent_count bigint,
  attendance_rate numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class)) then
    raise exception 'Only the assigned teacher or an active administrator can view attendance summaries.' using errcode = '42501';
  end if;

  return query
  select gp.id, gp.name, gp.sequence, sem.name, ay.name, gp.starts_on, gp.ends_on,
    stats.completed_sessions, stats.present_count, stats.absent_count,
    case when stats.present_count + stats.absent_count = 0 then null
      else round(stats.present_count::numeric * 100 / (stats.present_count + stats.absent_count), 1) end
  from public.classes c
  join public.semesters sem on sem.id = c.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  join public.grading_periods gp on gp.semester_id = sem.id
  cross join lateral (
    select count(distinct s.id) as completed_sessions,
      count(r.student_id) as present_count,
      count(e.student_id) - count(r.student_id) as absent_count
    from public.attendance_sessions s
    join public.class_enrollments e on e.class_id = s.class_id and e.enrolled_at is not null
      and e.enrolled_at <= s.starts_at and e.status in ('enrolled', 'removed')
    join public.profiles p on p.id = e.student_id and p.role = 'student'
    left join public.attendance_records r on r.session_id = s.id and r.student_id = e.student_id
    where s.class_id = c.id and (s.ended_at is not null or s.expires_at <= now())
      and s.starts_at::date between gp.starts_on and gp.ends_on
  ) stats
  where c.id = target_class
  order by gp.starts_on, gp.sequence;
end;
$$;
revoke all on function public.get_class_attendance_period_summary(uuid) from public, anon;
grant execute on function public.get_class_attendance_period_summary(uuid) to authenticated;

create or replace function public.get_school_attendance_period_summary()
returns table (
  grading_period_id uuid,
  grading_period_name text,
  grading_period_sequence integer,
  semester_name text,
  academic_year_name text,
  starts_on date,
  ends_on date,
  classes_with_sessions bigint,
  completed_sessions bigint,
  present_count bigint,
  absent_count bigint,
  attendance_rate numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_admin() then
    raise exception 'Super admin access is required to view school attendance summaries.' using errcode = '42501';
  end if;

  return query
  select gp.id, gp.name, gp.sequence, sem.name, ay.name, gp.starts_on, gp.ends_on,
    stats.classes_with_sessions, stats.completed_sessions, stats.present_count, stats.absent_count,
    case when stats.present_count + stats.absent_count = 0 then null
      else round(stats.present_count::numeric * 100 / (stats.present_count + stats.absent_count), 1) end
  from public.grading_periods gp
  join public.semesters sem on sem.id = gp.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  cross join lateral (
    select count(distinct c.id) filter (where exists (
        select 1 from public.attendance_sessions sx where sx.class_id = c.id
          and (sx.ended_at is not null or sx.expires_at <= now())
          and sx.starts_at::date between gp.starts_on and gp.ends_on
      )) as classes_with_sessions,
      count(distinct s.id) as completed_sessions,
      count(r.student_id) as present_count,
      count(e.student_id) - count(r.student_id) as absent_count
    from public.classes c
    left join public.attendance_sessions s on s.class_id = c.id
      and (s.ended_at is not null or s.expires_at <= now())
      and s.starts_at::date between gp.starts_on and gp.ends_on
    left join public.class_enrollments e on e.class_id = s.class_id and e.enrolled_at is not null
      and e.enrolled_at <= s.starts_at and e.status in ('enrolled', 'removed')
    left join public.profiles p on p.id = e.student_id and p.role = 'student'
    left join public.attendance_records r on r.session_id = s.id and r.student_id = e.student_id
    where c.semester_id = sem.id
  ) stats
  order by ay.starts_on desc, sem.starts_on, gp.sequence;
end;
$$;
revoke all on function public.get_school_attendance_period_summary() from public, anon;
grant execute on function public.get_school_attendance_period_summary() to authenticated;
