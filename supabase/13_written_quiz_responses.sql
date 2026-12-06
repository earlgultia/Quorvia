-- Step 13: short-answer questions and teacher grading for quiz/exam attempts.
-- Run after step 12.

alter table public.question_bank add column if not exists question_type text not null default 'multiple_choice';
alter table public.question_bank add column if not exists expected_response text not null default '';
alter table public.question_bank alter column options drop not null;
alter table public.question_bank alter column answer_index drop not null;
alter table public.question_bank drop constraint if exists question_bank_options_check;
alter table public.question_bank drop constraint if exists question_bank_answer_index_check;
alter table public.question_bank drop constraint if exists question_bank_check;
alter table public.question_bank drop constraint if exists question_bank_type_check;
alter table public.question_bank drop constraint if exists question_bank_expected_response_check;
alter table public.question_bank drop constraint if exists question_bank_content_check;
alter table public.question_bank add constraint question_bank_type_check check (question_type in ('multiple_choice','short_answer'));
alter table public.question_bank add constraint question_bank_expected_response_check check (length(expected_response) <= 4000);
alter table public.question_bank add constraint question_bank_content_check check (
  (question_type = 'multiple_choice' and jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6
    and answer_index is not null and answer_index >= 0 and answer_index < jsonb_array_length(options))
  or (question_type = 'short_answer' and options is null and answer_index is null)
);

alter table public.quiz_questions add column if not exists question_type text not null default 'multiple_choice';
update public.quiz_questions qq set question_type = qb.question_type from public.question_bank qb where qb.id = qq.question_id;
alter table public.quiz_questions drop constraint if exists quiz_questions_type_check;
alter table public.quiz_questions add constraint quiz_questions_type_check check (question_type in ('multiple_choice','short_answer'));

alter table public.quiz_attempts drop constraint if exists quiz_attempts_status_check;
alter table public.quiz_attempts add constraint quiz_attempts_status_check check (status in ('in_progress','needs_grading','submitted','expired'));
alter table public.quiz_attempt_answers alter column selected_index drop not null;
alter table public.quiz_attempt_answers alter column is_correct drop not null;
alter table public.quiz_attempt_answers alter column points_awarded drop not null;
alter table public.quiz_attempt_answers add column if not exists response_text text;
alter table public.quiz_attempt_answers add column if not exists teacher_feedback text;
alter table public.quiz_attempt_answers add column if not exists manual_points_awarded numeric(8,2);
alter table public.quiz_attempt_answers drop constraint if exists quiz_attempt_answers_selected_index_check;
alter table public.quiz_attempt_answers drop constraint if exists quiz_attempt_answers_response_check;
alter table public.quiz_attempt_answers drop constraint if exists quiz_attempt_answers_feedback_check;
alter table public.quiz_attempt_answers add constraint quiz_attempt_answers_response_check check (
  (selected_index is not null and selected_index >= 0 and response_text is null and is_correct is not null and points_awarded is not null and manual_points_awarded is null)
  or (selected_index is null and response_text is not null and length(response_text) <= 20000 and is_correct is null and points_awarded is null
    and (manual_points_awarded is null or manual_points_awarded >= 0))
);
alter table public.quiz_attempt_answers add constraint quiz_attempt_answers_feedback_check check (teacher_feedback is null or length(teacher_feedback) <= 10000);

create or replace function public.validate_question_bank_entry()
returns trigger language plpgsql set search_path = ''
as $$
declare option_value jsonb; topic_class uuid;
begin
  if new.question_type = 'multiple_choice' then
    if jsonb_typeof(new.options) <> 'array' or jsonb_array_length(new.options) < 2 or jsonb_array_length(new.options) > 6 then
      raise exception 'Multiple-choice questions need two to six choices.' using errcode = '23514';
    end if;
    for option_value in select value from jsonb_array_elements(new.options) loop
      if jsonb_typeof(option_value) <> 'string' or length(trim(option_value #>> '{}')) = 0 then
        raise exception 'Each question choice must contain text.' using errcode = '23514';
      end if;
    end loop;
    if new.answer_index is null or new.answer_index < 0 or new.answer_index >= jsonb_array_length(new.options) then
      raise exception 'Correct choice must match one of the available choices.' using errcode = '23514';
    end if;
  elsif new.question_type = 'short_answer' then
    if new.options is not null or new.answer_index is not null then raise exception 'Short-answer questions do not use choices or an answer key.' using errcode = '23514'; end if;
  else raise exception 'Unsupported question type.' using errcode = '23514';
  end if;
  if new.topic_id is not null then
    select t.class_id into topic_class from public.class_topics t where t.id = new.topic_id;
    if topic_class is distinct from new.class_id then raise exception 'Question topic must belong to this class.' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;

create or replace function public.validate_quiz_question()
returns trigger language plpgsql set search_path = ''
as $$
declare q_class uuid; question_options jsonb; question_answer integer; q_type text;
begin
  select b.class_id, b.options, b.answer_index, b.question_type into q_class, question_options, question_answer, q_type
  from public.question_bank b where b.id = new.question_id;
  if q_class is null then raise exception 'Question not found.' using errcode = '23503'; end if;
  if not exists (select 1 from public.quizzes q where q.id = new.quiz_id and q.class_id = q_class) then raise exception 'Quiz and question must belong to the same class.' using errcode = '23514'; end if;
  if new.question_type is distinct from q_type then raise exception 'Quiz question type does not match its question bank entry.' using errcode = '23514'; end if;
  if q_type = 'multiple_choice' and (question_answer is null or question_answer < 0 or question_answer >= jsonb_array_length(question_options)) then raise exception 'Question answer is invalid.' using errcode = '23514'; end if;
  return new;
end;
$$;

create or replace function public.get_quiz_attempt_questions(target_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; result jsonb; class_id uuid;
begin
  select * into a from public.quiz_attempts where id = target_attempt;
  if not found or a.student_id <> (select auth.uid()) or a.status <> 'in_progress' then raise exception 'Quiz attempt is unavailable.' using errcode = '42501'; end if;
  select q.class_id into class_id from public.quizzes q where q.id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  select jsonb_agg(jsonb_build_object('question_id', b.id, 'question_type', qq.question_type, 'prompt', b.prompt, 'options', b.options, 'points', qq.points, 'position', qq.position) order by qq.position)
  into result from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id where qq.quiz_id = a.quiz_id;
  return coalesce(result, '[]'::jsonb);
end;
$$;

create or replace function public.submit_quiz_attempt(target_attempt uuid, submitted_answers jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; q public.quizzes%rowtype; item jsonb; qid uuid; chosen integer; written text; bank public.question_bank%rowtype; question_points numeric; awarded numeric; correct boolean; total numeric := 0; answer_count integer := 0; pending_count integer := 0;
begin
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> (select auth.uid()) then raise exception 'Quiz attempt not found.' using errcode = '42501'; end if;
  if a.status <> 'in_progress' then raise exception 'This quiz attempt was already submitted.' using errcode = '23514'; end if;
  if jsonb_typeof(submitted_answers) <> 'array' then raise exception 'Answers must be submitted as a list.' using errcode = '22023'; end if;
  if now() > a.ends_at then
    update public.quiz_attempts set status = 'expired', submitted_at = now(), score = 0 where id = a.id;
    return jsonb_build_object('status','expired','score',0,'max_score',a.max_score);
  end if;
  select * into q from public.quizzes where id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  for item in select value from jsonb_array_elements(submitted_answers) loop
    qid := (item ->> 'question_id')::uuid;
    select b.* into bank from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id where qq.quiz_id = q.id and b.id = qid;
    if not found then raise exception 'An answer does not match this quiz.' using errcode = '22023'; end if;
    select qq.points into question_points from public.quiz_questions qq where qq.quiz_id = q.id and qq.question_id = qid;
    if exists (select 1 from public.quiz_attempt_answers aa where aa.attempt_id = a.id and aa.question_id = qid) then raise exception 'A question was answered more than once.' using errcode = '22023'; end if;
    if bank.question_type = 'multiple_choice' then
      chosen := (item ->> 'selected_index')::integer;
      if chosen is null or chosen < 0 or chosen >= jsonb_array_length(bank.options) then raise exception 'Choose an available answer.' using errcode = '22023'; end if;
      correct := chosen = bank.answer_index;
      awarded := case when correct then question_points else 0 end;
      total := total + awarded;
      insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, is_correct, points_awarded)
      values (a.id, qid, chosen, correct, awarded);
    else
      written := nullif(trim(item ->> 'response_text'), '');
      if written is null or length(written) > 20000 then raise exception 'Enter a written response of up to 20,000 characters.' using errcode = '22023'; end if;
      pending_count := pending_count + 1;
      insert into public.quiz_attempt_answers(attempt_id, question_id, response_text)
      values (a.id, qid, written);
    end if;
    answer_count := answer_count + 1;
  end loop;
  update public.quiz_attempts set status = case when pending_count > 0 then 'needs_grading' else 'submitted' end,
    submitted_at = now(), score = total where id = a.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'quiz_attempt_submitted', 'quiz_attempt', a.id, jsonb_build_object('quiz_id', q.id, 'score', total, 'max_score', a.max_score, 'answered', answer_count, 'pending_manual', pending_count));
  return jsonb_build_object('status', case when pending_count > 0 then 'needs_grading' else 'submitted' end, 'score', total, 'max_score', a.max_score, 'answered', answer_count, 'pending_manual', pending_count);
end;
$$;

create or replace function public.grade_quiz_written_response(target_answer uuid, awarded_score numeric, teacher_feedback text)
returns void language plpgsql security definer set search_path = ''
as $$
declare answer public.quiz_attempt_answers%rowtype; attempt public.quiz_attempts%rowtype; question_points numeric; quiz_class uuid; pending integer; recomputed numeric;
begin
  select aa.* into answer from public.quiz_attempt_answers aa where aa.id = target_answer for update;
  if not found or answer.response_text is null then raise exception 'Written response not found.' using errcode = '22023'; end if;
  select a.* into attempt from public.quiz_attempts a where a.id = answer.attempt_id for update;
  select qq.points, q.class_id into question_points, quiz_class from public.quiz_questions qq join public.quizzes q on q.id = qq.quiz_id where qq.quiz_id = attempt.quiz_id and qq.question_id = answer.question_id;
  if not public.is_active_admin() and not public.is_active_teacher_of(quiz_class) then raise exception 'You are not authorized to grade this response.' using errcode = '42501'; end if;
  if attempt.status not in ('needs_grading','submitted') then raise exception 'This attempt is not ready for grading.' using errcode = '23514'; end if;
  if awarded_score is null or awarded_score < 0 or awarded_score > question_points then raise exception 'Score must be between zero and the question maximum.' using errcode = '23514'; end if;
  if length(coalesce(teacher_feedback,'')) > 10000 then raise exception 'Feedback is too long.' using errcode = '23514'; end if;
  update public.quiz_attempt_answers set manual_points_awarded = awarded_score, teacher_feedback = nullif(teacher_feedback,'') where id = answer.id;
  select count(*) into pending from public.quiz_attempt_answers aa where aa.attempt_id = attempt.id and aa.response_text is not null and aa.manual_points_awarded is null;
  select coalesce(sum(coalesce(aa.points_awarded, aa.manual_points_awarded, 0)),0) into recomputed from public.quiz_attempt_answers aa where aa.attempt_id = attempt.id;
  update public.quiz_attempts set score = recomputed, status = case when pending = 0 then 'submitted' else 'needs_grading' end where id = attempt.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'quiz_written_response_graded', 'quiz_attempt_answer', answer.id, jsonb_build_object('attempt_id',attempt.id,'score',awarded_score,'max_points',question_points,'pending_manual',pending));
end;
$$;

create or replace function public.get_student_quiz_written_feedback(target_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; result jsonb;
begin
  select * into a from public.quiz_attempts where id = target_attempt;
  if not found or a.student_id <> (select auth.uid()) or a.status not in ('needs_grading','submitted') then
    raise exception 'Quiz attempt is unavailable.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'question_id', b.id, 'prompt', b.prompt, 'response_text', aa.response_text,
    'points', qq.points, 'awarded_points', aa.manual_points_awarded, 'feedback', aa.teacher_feedback
  ) order by qq.position), '[]'::jsonb)
  into result
  from public.quiz_attempt_answers aa
  join public.quiz_questions qq on qq.quiz_id = a.quiz_id and qq.question_id = aa.question_id
  join public.question_bank b on b.id = aa.question_id
  where aa.attempt_id = a.id and aa.response_text is not null;
  return result;
end;
$$;
revoke all on function public.grade_quiz_written_response(uuid,numeric,text) from public;
grant execute on function public.grade_quiz_written_response(uuid,numeric,text) to authenticated;
revoke all on function public.get_student_quiz_written_feedback(uuid) from public;
grant execute on function public.get_student_quiz_written_feedback(uuid) to authenticated;
