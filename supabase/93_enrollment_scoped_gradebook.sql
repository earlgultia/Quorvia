-- Step 93: exclude classwork that was already closed before a student's enrollment. Apply after step 22.
-- This keeps newly enrolled students from receiving zeros for work they could not access.
begin;

create or replace function public.compute_class_gradebook(target_class uuid, target_period uuid default null)
returns table (
  student_id uuid,
  assignment_percentage numeric,
  assessment_percentage numeric,
  overall_percentage numeric,
  grade_label text,
  is_passing boolean,
  graded_assignments integer,
  possible_assignments integer,
  pending_assignments integer,
  graded_assessments integer,
  possible_assessments integer,
  pending_assessments integer
)
language sql security definer set search_path = ''
as $$
  with roster as (
    select e.student_id, coalesce(e.enrolled_at, e.requested_at) as enrolled_at from public.class_enrollments e
    join public.profiles p on p.id = e.student_id and p.role = 'student' and p.is_active
    where e.class_id = target_class and e.status = 'enrolled'
  ),
  weights as (
    select coalesce((select s.assignment_weight from public.class_gradebook_settings s where s.class_id = target_class), 50)::numeric as assignment_weight,
      coalesce((select s.assessment_weight from public.class_gradebook_settings s where s.class_id = target_class), 50)::numeric as assessment_weight,
      coalesce((select p.passing_percentage from public.school_grading_policies p where p.id), 75)::numeric as passing_percentage
  ),
  assignments as (
    select a.id, a.max_points, a.due_at from public.assignments a
    where a.class_id = target_class and a.published_at <= now() and a.archived_at is null
      and (target_period is null or a.grading_period_id = target_period)
  ),
  assignment_scores as (
    select r.student_id,
      coalesce(sum(case when s.status = 'returned' then coalesce(s.score, 0) else 0 end), 0)::numeric as earned,
      coalesce(sum(case when s.status = 'returned' or (s.id is null and a.due_at < now()) then a.max_points else 0 end), 0)::numeric as possible,
      count(*) filter (where s.status = 'returned')::integer as graded_count,
      count(*) filter (where s.status = 'returned' or (s.id is null and a.due_at < now()))::integer as possible_count,
      count(*) filter (where s.status = 'submitted')::integer as pending_count
    from roster r join assignments a on a.due_at >= r.enrolled_at
    left join public.assignment_submissions s on s.assignment_id = a.id and s.student_id = r.student_id
    group by r.student_id
  ),
  closed_assessments as (
    select q.id, q.closes_at, coalesce((select sum(qq.points) from public.quiz_questions qq where qq.quiz_id = q.id), 0)::numeric as max_points
    from public.quizzes q
    where q.class_id = target_class and q.published_at is not null and q.archived_at is null and q.closes_at <= now()
      and (target_period is null or q.grading_period_id = target_period)
  ),
  assessment_scores as (
    select r.student_id,
      coalesce(sum(case when c.max_points > 0 and (latest.id is null or latest.status in ('submitted','expired')) then coalesce(latest.score, 0) else 0 end), 0)::numeric as earned,
      coalesce(sum(case when c.max_points > 0 and (latest.id is null or latest.status in ('submitted','expired')) then c.max_points else 0 end), 0)::numeric as possible,
      count(*) filter (where c.max_points > 0 and latest.status in ('submitted','expired'))::integer as graded_count,
      count(*) filter (where c.max_points > 0 and (latest.id is null or latest.status in ('submitted','expired')))::integer as possible_count,
      count(*) filter (where c.max_points > 0 and latest.status in ('needs_grading','in_progress'))::integer as pending_count
    from roster r join closed_assessments c on c.closes_at >= r.enrolled_at
    left join lateral (
      select a.id, a.status, a.score from public.quiz_attempts a
      where a.quiz_id = c.id and a.student_id = r.student_id order by a.attempt_number desc limit 1
    ) latest on true
    group by r.student_id
  ),
  percentages as (
    select r.student_id,
      case when coalesce(a.possible, 0) > 0 then round(a.earned / a.possible * 100, 2) end as assignment_percentage,
      case when coalesce(q.possible, 0) > 0 then round(q.earned / q.possible * 100, 2) end as assessment_percentage,
      coalesce(a.graded_count, 0)::integer as graded_assignments, coalesce(a.possible_count, 0)::integer as possible_assignments,
      coalesce(a.pending_count, 0)::integer as pending_assignments, coalesce(q.graded_count, 0)::integer as graded_assessments,
      coalesce(q.possible_count, 0)::integer as possible_assessments, coalesce(q.pending_count, 0)::integer as pending_assessments,
      w.assignment_weight, w.assessment_weight, w.passing_percentage
    from roster r cross join weights w left join assignment_scores a on a.student_id = r.student_id
    left join assessment_scores q on q.student_id = r.student_id
  ),
  combined as (
    select p.*,
      case when (case when p.assignment_percentage is not null then p.assignment_weight else 0 end
        + case when p.assessment_percentage is not null then p.assessment_weight else 0 end) > 0
      then round(((coalesce(p.assignment_percentage, 0) * case when p.assignment_percentage is not null then p.assignment_weight else 0 end)
        + (coalesce(p.assessment_percentage, 0) * case when p.assessment_percentage is not null then p.assessment_weight else 0 end))
        / (case when p.assignment_percentage is not null then p.assignment_weight else 0 end
          + case when p.assessment_percentage is not null then p.assessment_weight else 0 end), 2) end as overall
    from percentages p
  )
  select c.student_id, c.assignment_percentage, c.assessment_percentage, c.overall, band.label,
    case when c.overall is null then null else c.overall >= c.passing_percentage end,
    c.graded_assignments, c.possible_assignments, c.pending_assignments,
    c.graded_assessments, c.possible_assessments, c.pending_assessments
  from combined c left join lateral (
    select b.label from public.school_grade_bands b where b.minimum_percentage <= c.overall order by b.minimum_percentage desc limit 1
  ) band on true
  order by c.overall desc nulls last, c.student_id;
$$;

-- Keep this calculation internal; callers must use the teacher/student-scoped RPCs.
revoke all on function public.compute_class_gradebook(uuid, uuid) from public, anon, authenticated;

-- Gradebook entry points are callable only by authenticated users. Revoking PUBLIC
-- alone leaves Supabase's anon role able to inherit the default EXECUTE grant.
revoke all on function public.save_class_gradebook_weights(uuid, numeric, numeric) from public, anon;
revoke all on function public.get_class_gradebook(uuid, uuid) from public, anon;
revoke all on function public.publish_class_gradebook(uuid, uuid) from public, anon;
revoke all on function public.get_student_published_grade(uuid, uuid) from public, anon;
grant execute on function public.save_class_gradebook_weights(uuid, numeric, numeric) to authenticated;
grant execute on function public.get_class_gradebook(uuid, uuid) to authenticated;
grant execute on function public.publish_class_gradebook(uuid, uuid) to authenticated;
grant execute on function public.get_student_published_grade(uuid, uuid) to authenticated;

commit;
