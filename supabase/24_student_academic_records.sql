-- Step 24: private student academic records across classes and grading periods.
-- Run after step 23 in the Supabase SQL Editor.

create or replace function public.get_student_academic_records()
returns table (
  class_id uuid,
  class_name text,
  class_section text,
  subject_name text,
  academic_year_name text,
  semester_name text,
  grading_period_id uuid,
  grading_period_name text,
  grading_period_sequence integer,
  assignment_percentage numeric,
  assessment_percentage numeric,
  overall_percentage numeric,
  grade_label text,
  is_passing boolean,
  published_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'student'::public.app_role
      and p.is_active
  ) then
    raise exception 'An active student account is required to view academic records.' using errcode = '42501';
  end if;

  return query
  select
    c.id,
    c.name,
    c.section,
    s.name,
    ay.name,
    sem.name,
    gp.id,
    gp.name,
    gp.sequence,
    g.assignment_percentage,
    g.assessment_percentage,
    g.overall_percentage,
    g.grade_label,
    g.is_passing,
    g.published_at
  from public.class_published_grades g
  join public.classes c on c.id = g.class_id
  left join public.subjects s on s.id = c.subject_id
  left join public.academic_years ay on ay.id = c.academic_year_id
  left join public.semesters sem on sem.id = c.semester_id
  left join public.grading_periods gp on gp.id = g.grading_period_id
  where g.student_id = (select auth.uid())
  order by ay.starts_on desc nulls last, c.name, gp.sequence nulls first, g.published_at desc;
end;
$$;

revoke all on function public.get_student_academic_records() from public, anon;
grant execute on function public.get_student_academic_records() to authenticated;
