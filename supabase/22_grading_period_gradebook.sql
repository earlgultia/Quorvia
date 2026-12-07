-- Step 22: tag classwork with grading periods and publish period-scoped grades.
-- Run after step 21.

alter table public.assignments add column if not exists grading_period_id uuid references public.grading_periods(id) on delete set null;
alter table public.quizzes add column if not exists grading_period_id uuid references public.grading_periods(id) on delete set null;

create or replace function public.validate_assignment_grading_period()
returns trigger language plpgsql set search_path = ''
as $$
declare class_semester uuid; period_semester uuid;
begin
  if tg_op = 'UPDATE' and new.grading_period_id is distinct from old.grading_period_id
     and exists (select 1 from public.assignment_submissions s where s.assignment_id = old.id) then
    raise exception 'A grading period cannot be changed after students have submitted work.' using errcode = '23514';
  end if;
  if new.grading_period_id is null then return new; end if;
  select c.semester_id into class_semester from public.classes c where c.id = new.class_id;
  select gp.semester_id into period_semester from public.grading_periods gp where gp.id = new.grading_period_id;
  if period_semester is null or period_semester is distinct from class_semester then
    raise exception 'Choose a grading period from this class semester.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists assignments_validate_grading_period on public.assignments;
create trigger assignments_validate_grading_period before insert or update of class_id, grading_period_id on public.assignments
for each row execute function public.validate_assignment_grading_period();

create or replace function public.validate_quiz_grading_period()
returns trigger language plpgsql set search_path = ''
as $$
declare class_semester uuid; period_semester uuid;
begin
  if tg_op = 'UPDATE' and old.published_at is not null and new.grading_period_id is distinct from old.grading_period_id then
    raise exception 'A published assessment cannot be moved to another grading period.' using errcode = '23514';
  end if;
  if new.grading_period_id is null then return new; end if;
  select c.semester_id into class_semester from public.classes c where c.id = new.class_id;
  select gp.semester_id into period_semester from public.grading_periods gp where gp.id = new.grading_period_id;
  if period_semester is null or period_semester is distinct from class_semester then
    raise exception 'Choose a grading period from this class semester.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists quizzes_validate_grading_period on public.quizzes;
create trigger quizzes_validate_grading_period before insert or update of class_id, grading_period_id on public.quizzes
for each row execute function public.validate_quiz_grading_period();

create or replace function public.guard_class_grading_period_reassignment()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.semester_id is distinct from old.semester_id then
    if exists (select 1 from public.assignments a join public.grading_periods gp on gp.id = a.grading_period_id
      where a.class_id = old.id and gp.semester_id is distinct from new.semester_id)
      or exists (select 1 from public.quizzes q join public.grading_periods gp on gp.id = q.grading_period_id
      where q.class_id = old.id and gp.semester_id is distinct from new.semester_id) then
      raise exception 'Move or remove classwork grading-period assignments before changing the class semester.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists classes_guard_grading_period_reassignment on public.classes;
create trigger classes_guard_grading_period_reassignment before update of semester_id on public.classes
for each row execute function public.guard_class_grading_period_reassignment();

alter table public.class_published_grades add column if not exists grading_period_id uuid references public.grading_periods(id) on delete cascade;
alter table public.class_published_grades add column if not exists grade_scope uuid not null default '00000000-0000-0000-0000-000000000000';
alter table public.class_published_grades drop constraint if exists class_published_grades_pkey;
alter table public.class_published_grades drop constraint if exists class_published_grades_scope_check;
alter table public.class_published_grades add constraint class_published_grades_scope_check
  check (grade_scope = coalesce(grading_period_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table public.class_published_grades add constraint class_published_grades_pkey primary key (class_id, student_id, grade_scope);
create index if not exists class_published_grades_period_idx on public.class_published_grades(class_id, grading_period_id, published_at desc);

drop function if exists public.get_class_gradebook(uuid);
drop function if exists public.publish_class_gradebook(uuid);
drop function if exists public.get_student_published_grade(uuid);
drop function if exists public.compute_class_gradebook(uuid);

create or replace function public.get_class_grading_periods(target_class uuid)
returns table (period_id uuid, name text, sequence integer, starts_on date, ends_on date)
language plpgsql security definer set search_path = ''
as $$
declare class_semester uuid;
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class) or public.is_enrolled_student(target_class)) then
    raise exception 'You are not authorized to view this class grading calendar.' using errcode = '42501';
  end if;
  select c.semester_id into class_semester from public.classes c where c.id = target_class;
  return query select gp.id, gp.name, gp.sequence, gp.starts_on, gp.ends_on
    from public.grading_periods gp where gp.semester_id = class_semester order by gp.sequence;
end;
$$;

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
    select e.student_id from public.class_enrollments e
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
    from roster r cross join assignments a
    left join public.assignment_submissions s on s.assignment_id = a.id and s.student_id = r.student_id
    group by r.student_id
  ),
  closed_assessments as (
    select q.id, coalesce((select sum(qq.points) from public.quiz_questions qq where qq.quiz_id = q.id), 0)::numeric as max_points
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
    from roster r cross join closed_assessments c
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

create or replace function public.get_class_gradebook(target_class uuid, target_period uuid default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare result jsonb; assignments_weight numeric; assessments_weight numeric; last_published timestamptz; period_name text;
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class)) then
    raise exception 'Only the assigned teacher or an active administrator can view the class gradebook.' using errcode = '42501';
  end if;
  if target_period is not null and not exists (
    select 1 from public.classes c join public.grading_periods gp on gp.semester_id = c.semester_id
    where c.id = target_class and gp.id = target_period
  ) then raise exception 'Choose a grading period from this class semester.' using errcode = '22023'; end if;
  perform public.finalize_expired_quiz_attempts(target_class);
  select coalesce((select s.assignment_weight from public.class_gradebook_settings s where s.class_id = target_class), 50),
    coalesce((select s.assessment_weight from public.class_gradebook_settings s where s.class_id = target_class), 50),
    (select max(g.published_at) from public.class_published_grades g where g.class_id = target_class and g.grading_period_id is not distinct from target_period),
    (select gp.name from public.grading_periods gp where gp.id = target_period)
  into assignments_weight, assessments_weight, last_published, period_name;
  select jsonb_build_object('grading_period_id', target_period, 'grading_period_name', period_name,
    'assignment_weight', assignments_weight, 'assessment_weight', assessments_weight, 'published_at', last_published,
    'periods', coalesce((select jsonb_agg(jsonb_build_object('period_id', gp.id, 'name', gp.name, 'sequence', gp.sequence,
      'starts_on', gp.starts_on, 'ends_on', gp.ends_on) order by gp.sequence)
      from public.classes c join public.grading_periods gp on gp.semester_id = c.semester_id where c.id = target_class), '[]'::jsonb),
    'students', coalesce(jsonb_agg(jsonb_build_object(
      'student_id', p.student_id, 'first_name', pr.first_name, 'middle_name', pr.middle_name, 'last_name', pr.last_name,
      'student_number', pr.student_number, 'assignment_percentage', p.assignment_percentage,
      'assessment_percentage', p.assessment_percentage, 'overall_percentage', p.overall_percentage,
      'grade_label', p.grade_label, 'is_passing', p.is_passing, 'graded_assignments', p.graded_assignments,
      'possible_assignments', p.possible_assignments, 'pending_assignments', p.pending_assignments,
      'graded_assessments', p.graded_assessments, 'possible_assessments', p.possible_assessments,
      'pending_assessments', p.pending_assessments, 'published_percentage', g.overall_percentage,
      'published_grade_label', g.grade_label, 'student_published_at', g.published_at
    ) order by p.overall_percentage desc nulls last, pr.last_name, pr.first_name), '[]'::jsonb))
  into result from public.compute_class_gradebook(target_class, target_period) p
  join public.profiles pr on pr.id = p.student_id
  left join public.class_published_grades g on g.class_id = target_class and g.student_id = p.student_id
    and g.grading_period_id is not distinct from target_period;
  return result;
end;
$$;

create or replace function public.publish_class_gradebook(target_class uuid, target_period uuid default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare published_time timestamptz := now(); published_count integer; target_scope uuid := coalesce(target_period, '00000000-0000-0000-0000-000000000000'::uuid);
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class)) then
    raise exception 'Only the assigned teacher or an active administrator can publish class grades.' using errcode = '42501';
  end if;
  if target_period is not null and not exists (
    select 1 from public.classes c join public.grading_periods gp on gp.semester_id = c.semester_id
    where c.id = target_class and gp.id = target_period
  ) then raise exception 'Choose a grading period from this class semester.' using errcode = '22023'; end if;
  perform public.finalize_expired_quiz_attempts(target_class);
  select count(*) into published_count from public.compute_class_gradebook(target_class, target_period) where overall_percentage is not null;
  if published_count = 0 then raise exception 'There are no completed, graded items to publish yet.' using errcode = '23514'; end if;
  delete from public.class_published_grades g where g.class_id = target_class and g.grade_scope = target_scope;
  insert into public.class_published_grades(class_id, student_id, grading_period_id, grade_scope, assignment_percentage,
    assessment_percentage, overall_percentage, grade_label, is_passing, published_at)
  select target_class, c.student_id, target_period, target_scope, c.assignment_percentage, c.assessment_percentage,
    c.overall_percentage, coalesce(c.grade_label, 'Ungraded'), coalesce(c.is_passing, false), published_time
  from public.compute_class_gradebook(target_class, target_period) c where c.overall_percentage is not null;
  insert into public.class_gradebook_settings(class_id, published_at, published_by, updated_by)
  values (target_class, published_time, (select auth.uid()), (select auth.uid()))
  on conflict (class_id) do update set published_at = excluded.published_at, published_by = excluded.published_by;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'class_grades_published', 'class', target_class,
    jsonb_build_object('grading_period_id', target_period, 'student_count', published_count, 'published_at', published_time));
  return jsonb_build_object('grading_period_id', target_period, 'published_at', published_time, 'student_count', published_count);
end;
$$;

create or replace function public.get_student_published_grade(target_class uuid, target_period uuid default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare result jsonb;
begin
  if not public.is_enrolled_student(target_class) then raise exception 'You are not enrolled in this class.' using errcode = '42501'; end if;
  if target_period is not null and not exists (
    select 1 from public.classes c join public.grading_periods gp on gp.semester_id = c.semester_id
    where c.id = target_class and gp.id = target_period
  ) then raise exception 'Choose a grading period from this class semester.' using errcode = '22023'; end if;
  select jsonb_build_object('grading_period_id', g.grading_period_id, 'assignment_percentage', g.assignment_percentage,
    'assessment_percentage', g.assessment_percentage, 'overall_percentage', g.overall_percentage,
    'grade_label', g.grade_label, 'is_passing', g.is_passing, 'published_at', g.published_at)
  into result from public.class_published_grades g
  where g.class_id = target_class and g.student_id = (select auth.uid()) and g.grading_period_id is not distinct from target_period;
  return result;
end;
$$;

revoke all on function public.validate_assignment_grading_period() from public;
revoke all on function public.validate_quiz_grading_period() from public;
revoke all on function public.guard_class_grading_period_reassignment() from public;
revoke all on function public.get_class_grading_periods(uuid) from public;
revoke all on function public.compute_class_gradebook(uuid,uuid) from public;
revoke all on function public.get_class_gradebook(uuid,uuid) from public;
revoke all on function public.publish_class_gradebook(uuid,uuid) from public;
revoke all on function public.get_student_published_grade(uuid,uuid) from public;
grant execute on function public.get_class_grading_periods(uuid) to authenticated;
grant execute on function public.get_class_gradebook(uuid,uuid) to authenticated;
grant execute on function public.publish_class_gradebook(uuid,uuid) to authenticated;
grant execute on function public.get_student_published_grade(uuid,uuid) to authenticated;
