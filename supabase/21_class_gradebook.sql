-- Step 21: class-wide grade calculations and controlled grade publishing.
-- Run after steps 11, 12, 13, 15, and 18.

create table if not exists public.class_gradebook_settings (
  class_id uuid primary key references public.classes(id) on delete cascade,
  assignment_weight numeric(5,2) not null default 50 check (assignment_weight between 0 and 100),
  assessment_weight numeric(5,2) not null default 50 check (assessment_weight between 0 and 100),
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  check (assignment_weight + assessment_weight = 100)
);

create table if not exists public.class_published_grades (
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  assignment_percentage numeric(5,2),
  assessment_percentage numeric(5,2),
  overall_percentage numeric(5,2) not null check (overall_percentage between 0 and 100),
  grade_label text not null,
  is_passing boolean not null,
  published_at timestamptz not null,
  primary key (class_id, student_id)
);
create index if not exists class_published_grades_student_idx on public.class_published_grades(student_id, published_at desc);

alter table public.class_gradebook_settings enable row level security;
alter table public.class_published_grades enable row level security;
revoke all on public.class_gradebook_settings, public.class_published_grades from anon, authenticated;

create or replace function public.compute_class_gradebook(target_class uuid)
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
language sql
security definer
set search_path = ''
as $$
  with roster as (
    select e.student_id
    from public.class_enrollments e
    join public.profiles p on p.id = e.student_id and p.role = 'student' and p.is_active
    where e.class_id = target_class and e.status = 'enrolled'
  ),
  weights as (
    select coalesce((select s.assignment_weight from public.class_gradebook_settings s where s.class_id = target_class), 50)::numeric as assignment_weight,
      coalesce((select s.assessment_weight from public.class_gradebook_settings s where s.class_id = target_class), 50)::numeric as assessment_weight,
      coalesce((select p.passing_percentage from public.school_grading_policies p where p.id), 75)::numeric as passing_percentage
  ),
  assignments as (
    select a.id, a.max_points, a.due_at
    from public.assignments a
    where a.class_id = target_class and a.published_at <= now() and a.archived_at is null
  ),
  assignment_scores as (
    select r.student_id,
      coalesce(sum(case when s.status = 'returned' then coalesce(s.score, 0) else 0 end), 0)::numeric as earned,
      coalesce(sum(case when s.status = 'returned' or (s.id is null and a.due_at < now()) then a.max_points else 0 end), 0)::numeric as possible,
      count(*) filter (where s.status = 'returned')::integer as graded_count,
      count(*) filter (where s.status = 'returned' or (s.id is null and a.due_at < now()))::integer as possible_count,
      count(*) filter (where s.status = 'submitted')::integer as pending_count
    from roster r cross join assignments a
    left join public.assignment_submissions s on s.assignment_id = a.id and s.student_id = r.student_id
    group by r.student_id
  ),
  closed_assessments as (
    select q.id,
      coalesce((select sum(qq.points) from public.quiz_questions qq where qq.quiz_id = q.id), 0)::numeric as max_points
    from public.quizzes q
    where q.class_id = target_class and q.published_at is not null and q.archived_at is null and q.closes_at <= now()
  ),
  assessment_scores as (
    select r.student_id,
      coalesce(sum(case when c.max_points > 0 and (latest.id is null or latest.status in ('submitted','expired'))
        then coalesce(latest.score, 0) else 0 end), 0)::numeric as earned,
      coalesce(sum(case when c.max_points > 0 and (latest.id is null or latest.status in ('submitted','expired'))
        then c.max_points else 0 end), 0)::numeric as possible,
      count(*) filter (where c.max_points > 0 and latest.status in ('submitted','expired'))::integer as graded_count,
      count(*) filter (where c.max_points > 0 and (latest.id is null or latest.status in ('submitted','expired')))::integer as possible_count,
      count(*) filter (where c.max_points > 0 and latest.status in ('needs_grading','in_progress'))::integer as pending_count
    from roster r cross join closed_assessments c
    left join lateral (
      select a.id, a.status, a.score
      from public.quiz_attempts a where a.quiz_id = c.id and a.student_id = r.student_id
      order by a.attempt_number desc limit 1
    ) latest on true
    group by r.student_id
  ),
  percentages as (
    select r.student_id,
      case when coalesce(a.possible, 0) > 0 then round(a.earned / a.possible * 100, 2) end as assignment_percentage,
      case when coalesce(q.possible, 0) > 0 then round(q.earned / q.possible * 100, 2) end as assessment_percentage,
      coalesce(a.graded_count, 0)::integer as graded_assignments,
      coalesce(a.possible_count, 0)::integer as possible_assignments,
      coalesce(a.pending_count, 0)::integer as pending_assignments,
      coalesce(q.graded_count, 0)::integer as graded_assessments,
      coalesce(q.possible_count, 0)::integer as possible_assessments,
      coalesce(q.pending_count, 0)::integer as pending_assessments,
      w.assignment_weight, w.assessment_weight, w.passing_percentage
    from roster r cross join weights w
    left join assignment_scores a on a.student_id = r.student_id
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
  select c.student_id, c.assignment_percentage, c.assessment_percentage, c.overall,
    band.label, case when c.overall is null then null else c.overall >= c.passing_percentage end,
    c.graded_assignments, c.possible_assignments, c.pending_assignments,
    c.graded_assessments, c.possible_assessments, c.pending_assessments
  from combined c
  left join lateral (
    select b.label from public.school_grade_bands b where b.minimum_percentage <= c.overall
    order by b.minimum_percentage desc limit 1
  ) band on true
  order by c.overall desc nulls last, c.student_id;
$$;

create or replace function public.save_class_gradebook_weights(target_class uuid, assignments_weight numeric, assessments_weight numeric)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class)) then
    raise exception 'Only the assigned teacher or an active administrator can manage this gradebook.' using errcode = '42501';
  end if;
  if assignments_weight is null or assessments_weight is null or assignments_weight < 0 or assessments_weight < 0
     or assignments_weight > 100 or assessments_weight > 100 or assignments_weight + assessments_weight <> 100 then
    raise exception 'Assignment and assessment weights must add up to 100 percent.' using errcode = '22023';
  end if;
  insert into public.class_gradebook_settings(class_id, assignment_weight, assessment_weight, updated_by, updated_at)
  values (target_class, assignments_weight, assessments_weight, (select auth.uid()), now())
  on conflict (class_id) do update set assignment_weight = excluded.assignment_weight,
    assessment_weight = excluded.assessment_weight, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'class_gradebook_weights_updated', 'class', target_class,
    jsonb_build_object('assignments_weight', assignments_weight, 'assessments_weight', assessments_weight));
end;
$$;

create or replace function public.get_class_gradebook(target_class uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare result jsonb; assignments_weight numeric; assessments_weight numeric; last_published timestamptz;
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class)) then
    raise exception 'Only the assigned teacher or an active administrator can view the class gradebook.' using errcode = '42501';
  end if;
  perform public.finalize_expired_quiz_attempts(target_class);
  select coalesce((select s.assignment_weight from public.class_gradebook_settings s where s.class_id = target_class), 50),
    coalesce((select s.assessment_weight from public.class_gradebook_settings s where s.class_id = target_class), 50),
    (select s.published_at from public.class_gradebook_settings s where s.class_id = target_class)
  into assignments_weight, assessments_weight, last_published;
  select jsonb_build_object('assignment_weight', assignments_weight, 'assessment_weight', assessments_weight,
    'published_at', last_published, 'students', coalesce(jsonb_agg(jsonb_build_object(
      'student_id', p.student_id, 'first_name', pr.first_name, 'middle_name', pr.middle_name,
      'last_name', pr.last_name, 'student_number', pr.student_number,
      'assignment_percentage', p.assignment_percentage, 'assessment_percentage', p.assessment_percentage,
      'overall_percentage', p.overall_percentage, 'grade_label', p.grade_label, 'is_passing', p.is_passing,
      'graded_assignments', p.graded_assignments, 'possible_assignments', p.possible_assignments,
      'pending_assignments', p.pending_assignments, 'graded_assessments', p.graded_assessments,
      'possible_assessments', p.possible_assessments, 'pending_assessments', p.pending_assessments,
      'published_percentage', g.overall_percentage, 'published_grade_label', g.grade_label,
      'student_published_at', g.published_at
    ) order by p.overall_percentage desc nulls last, pr.last_name, pr.first_name), '[]'::jsonb))
  into result
  from public.compute_class_gradebook(target_class) p
  join public.profiles pr on pr.id = p.student_id
  left join public.class_published_grades g on g.class_id = target_class and g.student_id = p.student_id;
  return result;
end;
$$;

create or replace function public.publish_class_gradebook(target_class uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare published_time timestamptz := now(); published_count integer;
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class)) then
    raise exception 'Only the assigned teacher or an active administrator can publish class grades.' using errcode = '42501';
  end if;
  perform public.finalize_expired_quiz_attempts(target_class);
  select count(*) into published_count from public.compute_class_gradebook(target_class) where overall_percentage is not null;
  if published_count = 0 then raise exception 'There are no completed, graded items to publish yet.' using errcode = '23514'; end if;
  insert into public.class_published_grades(class_id, student_id, assignment_percentage, assessment_percentage,
    overall_percentage, grade_label, is_passing, published_at)
  select target_class, c.student_id, c.assignment_percentage, c.assessment_percentage, c.overall_percentage,
    coalesce(c.grade_label, 'Ungraded'), coalesce(c.is_passing, false), published_time
  from public.compute_class_gradebook(target_class) c where c.overall_percentage is not null
  on conflict (class_id, student_id) do update set assignment_percentage = excluded.assignment_percentage,
    assessment_percentage = excluded.assessment_percentage, overall_percentage = excluded.overall_percentage,
    grade_label = excluded.grade_label, is_passing = excluded.is_passing, published_at = excluded.published_at;
  insert into public.class_gradebook_settings(class_id, published_at, published_by, updated_by)
  values (target_class, published_time, (select auth.uid()), (select auth.uid()))
  on conflict (class_id) do update set published_at = excluded.published_at, published_by = excluded.published_by;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'class_grades_published', 'class', target_class,
    jsonb_build_object('student_count', published_count, 'published_at', published_time));
  return jsonb_build_object('published_at', published_time, 'student_count', published_count);
end;
$$;

create or replace function public.get_student_published_grade(target_class uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare result jsonb;
begin
  if not public.is_enrolled_student(target_class) then raise exception 'You are not enrolled in this class.' using errcode = '42501'; end if;
  select jsonb_build_object('assignment_percentage', g.assignment_percentage,
    'assessment_percentage', g.assessment_percentage, 'overall_percentage', g.overall_percentage,
    'grade_label', g.grade_label, 'is_passing', g.is_passing, 'published_at', g.published_at)
  into result from public.class_published_grades g
  where g.class_id = target_class and g.student_id = (select auth.uid());
  return result;
end;
$$;

revoke all on function public.compute_class_gradebook(uuid) from public;
revoke all on function public.save_class_gradebook_weights(uuid,numeric,numeric) from public;
revoke all on function public.get_class_gradebook(uuid) from public;
revoke all on function public.publish_class_gradebook(uuid) from public;
revoke all on function public.get_student_published_grade(uuid) from public;
grant execute on function public.save_class_gradebook_weights(uuid,numeric,numeric) to authenticated;
grant execute on function public.get_class_gradebook(uuid) to authenticated;
grant execute on function public.publish_class_gradebook(uuid) to authenticated;
grant execute on function public.get_student_published_grade(uuid) to authenticated;
