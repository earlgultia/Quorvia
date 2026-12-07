-- Step 18: finalize timed-out attempts from their last server-saved answers.
-- Run after steps 12–17.

alter table public.quiz_attempts
  add column if not exists time_expired boolean not null default false;

update public.quiz_attempts set time_expired = true where status = 'expired' and not time_expired;

create or replace function public.finalize_expired_quiz_attempts(target_class uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  can_manage boolean := false;
  attempt_row public.quiz_attempts%rowtype;
  pending_count integer;
  final_score numeric;
  finalized_count integer := 0;
begin
  if caller is null then raise exception 'Sign in to update timed assessment attempts.' using errcode = '28000'; end if;
  can_manage := public.is_active_admin() or public.is_active_teacher_of(target_class);
  if not can_manage and not exists (
    select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active
  ) then raise exception 'You are not authorized to update these assessment attempts.' using errcode = '42501'; end if;
  if not can_manage and not public.is_enrolled_student(target_class) then
    raise exception 'You are not enrolled in this class.' using errcode = '42501';
  end if;

  for attempt_row in
    select a.* from public.quiz_attempts a
    join public.quizzes q on q.id = a.quiz_id
    where q.class_id = target_class and a.status = 'in_progress' and a.ends_at <= now()
      and (can_manage or a.student_id = caller)
    order by a.ends_at, a.id
    for update of a skip locked
  loop
    select count(*) filter (where aa.response_text is not null and aa.manual_points_awarded is null),
      coalesce(sum(coalesce(aa.points_awarded, aa.manual_points_awarded, 0)), 0)
    into pending_count, final_score
    from public.quiz_attempt_answers aa where aa.attempt_id = attempt_row.id;

    update public.quiz_attempts set
      status = case when pending_count > 0 then 'needs_grading' else 'expired' end,
      submitted_at = now(), score = final_score, time_expired = true
    where id = attempt_row.id and status = 'in_progress';

    if found then
      insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
      values (caller, 'quiz_attempt_expired', 'quiz_attempt', attempt_row.id,
        jsonb_build_object('quiz_id', attempt_row.quiz_id, 'score', final_score,
          'max_score', attempt_row.max_score, 'pending_manual', pending_count));
      finalized_count := finalized_count + 1;
    end if;
  end loop;

  return finalized_count;
end;
$$;

create or replace function public.submit_quiz_attempt(target_attempt uuid, submitted_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.quiz_attempts%rowtype;
  q public.quizzes%rowtype;
  item jsonb;
  pending_count integer;
  answer_count integer;
  total numeric;
begin
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> (select auth.uid()) then raise exception 'Quiz attempt not found.' using errcode = '42501'; end if;
  if a.status <> 'in_progress' then raise exception 'This quiz attempt was already submitted.' using errcode = '23514'; end if;
  if jsonb_typeof(submitted_answers) <> 'array' then raise exception 'Answers must be submitted as a list.' using errcode = '22023'; end if;
  select * into q from public.quizzes where id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;

  if now() >= a.ends_at then
    perform public.finalize_expired_quiz_attempts(q.class_id);
    select * into a from public.quiz_attempts where id = target_attempt;
    return jsonb_build_object('status', a.status, 'score', a.score, 'max_score', a.max_score,
      'time_expired', a.time_expired, 'pending_manual', (select count(*) from public.quiz_attempt_answers aa
        where aa.attempt_id = a.id and aa.response_text is not null and aa.manual_points_awarded is null));
  end if;

  for item in select value from jsonb_array_elements(submitted_answers) loop
    perform public.save_quiz_attempt_answer(a.id, (item ->> 'question_id')::uuid,
      (item ->> 'selected_index')::integer, item ->> 'response_text');
  end loop;
  select count(*) filter (where aa.response_text is not null and aa.manual_points_awarded is null), count(*),
    coalesce(sum(coalesce(aa.points_awarded, aa.manual_points_awarded, 0)), 0)
  into pending_count, answer_count, total
  from public.quiz_attempt_answers aa where aa.attempt_id = a.id;

  update public.quiz_attempts set status = case when pending_count > 0 then 'needs_grading' else 'submitted' end,
    submitted_at = now(), score = total, time_expired = false where id = a.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'quiz_attempt_submitted', 'quiz_attempt', a.id,
    jsonb_build_object('quiz_id', q.id, 'score', total, 'max_score', a.max_score,
      'answered', answer_count, 'pending_manual', pending_count));
  return jsonb_build_object('status', case when pending_count > 0 then 'needs_grading' else 'submitted' end,
    'score', total, 'max_score', a.max_score, 'answered', answer_count,
    'pending_manual', pending_count, 'time_expired', false);
end;
$$;

revoke all on function public.finalize_expired_quiz_attempts(uuid) from public;
grant execute on function public.finalize_expired_quiz_attempts(uuid) to authenticated;
revoke all on function public.submit_quiz_attempt(uuid,jsonb) from public;
grant execute on function public.submit_quiz_attempt(uuid,jsonb) to authenticated;
