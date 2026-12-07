-- Step 34: multiple-select questions with private answer keys and server-side all-or-nothing scoring.
-- Run after steps 13, 14, 16, 18, 28, 29, and 33.

alter table public.question_bank add column if not exists answer_indices integer[];
alter table public.quiz_attempt_answers add column if not exists selected_indices integer[];

alter table public.question_bank drop constraint if exists question_bank_type_check;
alter table public.question_bank add constraint question_bank_type_check
  check (question_type in ('multiple_choice','multiple_select','true_false','short_answer'));
alter table public.question_bank drop constraint if exists question_bank_content_check;
alter table public.question_bank add constraint question_bank_content_check check (
  (question_type = 'multiple_choice' and options is not null and jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6
    and answer_index is not null and answer_index >= 0 and answer_index < jsonb_array_length(options) and answer_indices is null)
  or (question_type = 'multiple_select' and options is not null and jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6
    and answer_index is null and answer_indices is not null and cardinality(answer_indices) between 1 and 6)
  or (question_type = 'true_false' and options = '["True","False"]'::jsonb and answer_index is not null and answer_index in (0,1) and answer_indices is null)
  or (question_type = 'short_answer' and options is null and answer_index is null and answer_indices is null)
);

alter table public.quiz_questions drop constraint if exists quiz_questions_type_check;
alter table public.quiz_questions add constraint quiz_questions_type_check
  check (question_type in ('multiple_choice','multiple_select','true_false','short_answer'));

alter table public.quiz_attempt_answers drop constraint if exists quiz_attempt_answers_response_check;
alter table public.quiz_attempt_answers add constraint quiz_attempt_answers_response_check check (
  (selected_index is not null and selected_indices is null and response_text is null
    and is_correct is not null and points_awarded is not null and manual_points_awarded is null)
  or (selected_index is null and selected_indices is not null and cardinality(selected_indices) between 1 and 6
    and response_text is null and is_correct is not null and points_awarded is not null and manual_points_awarded is null)
  or (selected_index is null and selected_indices is null and response_text is not null and length(response_text) <= 20000
    and is_correct is null and points_awarded is null and (manual_points_awarded is null or manual_points_awarded >= 0))
);

create or replace function public.validate_question_bank_entry()
returns trigger language plpgsql set search_path = ''
as $$
declare option_value jsonb; topic_class uuid;
begin
  if new.question_type in ('multiple_choice','multiple_select') then
    if new.options is null or jsonb_typeof(new.options) is distinct from 'array'
      or jsonb_array_length(new.options) < 2 or jsonb_array_length(new.options) > 6 then
      raise exception 'Choice questions need two to six choices.' using errcode = '23514';
    end if;
    for option_value in select value from jsonb_array_elements(new.options) loop
      if jsonb_typeof(option_value) <> 'string' or length(trim(option_value #>> '{}')) = 0 then
        raise exception 'Each question choice must contain text.' using errcode = '23514';
      end if;
    end loop;
    if new.question_type = 'multiple_choice' then
      if new.answer_index is null or new.answer_index < 0 or new.answer_index >= jsonb_array_length(new.options) or new.answer_indices is not null then
        raise exception 'Correct choice must match one available choice.' using errcode = '23514';
      end if;
    else
      if new.answer_index is not null or new.answer_indices is null or cardinality(new.answer_indices) < 1 then
        raise exception 'Choose at least one correct response.' using errcode = '23514';
      end if;
      if cardinality(new.answer_indices) <> cardinality(array(select distinct choice from unnest(new.answer_indices) as choices(choice))) then
        raise exception 'A correct response cannot be selected more than once.' using errcode = '23514';
      end if;
      if exists (select 1 from unnest(new.answer_indices) as choices(choice)
        where choice < 0 or choice >= jsonb_array_length(new.options)) then
        raise exception 'Correct responses must match available choices.' using errcode = '23514';
      end if;
      new.answer_indices := array(select choice from unnest(new.answer_indices) as choices(choice) order by choice);
    end if;
  elsif new.question_type = 'true_false' then
    if new.options is distinct from '["True","False"]'::jsonb or new.answer_index is null or new.answer_index not in (0,1) or new.answer_indices is not null then
      raise exception 'True/false questions must use True and False with one correct answer.' using errcode = '23514';
    end if;
  elsif new.question_type = 'short_answer' then
    if new.options is not null or new.answer_index is not null or new.answer_indices is not null then
      raise exception 'Short-answer questions do not use choices.' using errcode = '23514';
    end if;
  else raise exception 'Unsupported question type.' using errcode = '23514';
  end if;
  if new.topic_id is not null then
    select t.class_id into topic_class from public.class_topics t where t.id = new.topic_id;
    if topic_class is distinct from new.class_id then raise exception 'Question topic must belong to this class.' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;

drop trigger if exists question_bank_validate_entry on public.question_bank;
create trigger question_bank_validate_entry before insert or update of class_id, topic_id, options, answer_index, answer_indices, question_type
  on public.question_bank for each row execute function public.validate_question_bank_entry();

create or replace function public.validate_quiz_question()
returns trigger language plpgsql set search_path = ''
as $$
declare q_class uuid; question_options jsonb; question_answer integer; q_type text; question_answers integer[];
begin
  select b.class_id, b.options, b.answer_index, b.question_type, b.answer_indices
    into q_class, question_options, question_answer, q_type, question_answers
  from public.question_bank b where b.id = new.question_id;
  if q_class is null then raise exception 'Question not found.' using errcode = '23503'; end if;
  if not exists (select 1 from public.quizzes q where q.id = new.quiz_id and q.class_id = q_class) then
    raise exception 'Quiz and question must belong to the same class.' using errcode = '23514';
  end if;
  if new.question_type is distinct from q_type then raise exception 'Quiz question type does not match its question bank entry.' using errcode = '23514'; end if;
  if q_type = 'multiple_choice' and (question_answer is null or question_answer < 0 or question_answer >= jsonb_array_length(question_options)) then
    raise exception 'Question answer is invalid.' using errcode = '23514';
  end if;
  if q_type = 'multiple_select' and (question_answers is null or cardinality(question_answers) < 1
    or exists(select 1 from unnest(question_answers) as choices(choice) where choice < 0 or choice >= jsonb_array_length(question_options))) then
    raise exception 'Question answers are invalid.' using errcode = '23514';
  end if;
  if q_type = 'true_false' and (question_options is distinct from '["True","False"]'::jsonb or question_answer is null or question_answer not in (0,1)) then
    raise exception 'True/false answer is invalid.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.get_quiz_attempt_questions(target_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; q public.quizzes%rowtype; result jsonb; caller uuid := (select auth.uid());
begin
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> caller or a.status <> 'in_progress' then raise exception 'Quiz attempt is unavailable.' using errcode = '42501'; end if;
  if a.ends_at <= now() then raise exception 'This attempt has expired. Reload the class to finalize saved answers.' using errcode = '23514'; end if;
  select * into q from public.quizzes where id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  select jsonb_agg(jsonb_build_object('question_id', b.id, 'question_type', qq.question_type, 'prompt', b.prompt,
    'options', b.options, 'points', qq.points, 'position', qq.position,
    'selected_index', aa.selected_index, 'selected_indices', aa.selected_indices, 'response_text', aa.response_text)
    order by case when q.shuffle_questions then md5(a.id::text || b.id::text) end,
      case when not q.shuffle_questions then qq.position end)
  into result from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id
  left join public.quiz_attempt_answers aa on aa.attempt_id = a.id and aa.question_id = b.id
  where qq.quiz_id = a.quiz_id;
  return coalesce(result, '[]'::jsonb);
end;
$$;

create or replace function public.save_quiz_attempt_multi_answer(
  target_attempt uuid, target_question uuid, selected_choices integer[]
)
returns void language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; q public.question_bank%rowtype; qpoints numeric; quiz_class uuid; correct boolean;
begin
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> (select auth.uid()) then raise exception 'Quiz attempt not found.' using errcode = '42501'; end if;
  if a.status <> 'in_progress' then raise exception 'This quiz attempt is no longer open.' using errcode = '23514'; end if;
  if a.ends_at <= now() then raise exception 'The quiz time limit has ended.' using errcode = '23514'; end if;
  select c.class_id into quiz_class from public.quizzes c where c.id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(quiz_class) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  select b.* into q from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id
    where qq.quiz_id = a.quiz_id and qq.question_id = target_question;
  if not found then raise exception 'Question does not belong to this quiz.' using errcode = '22023'; end if;
  if q.question_type <> 'multiple_select' then raise exception 'This is not a multiple-select question.' using errcode = '22023'; end if;
  if selected_choices is null or cardinality(selected_choices) = 0 then
    delete from public.quiz_attempt_answers aa where aa.attempt_id = a.id and aa.question_id = q.id;
    return;
  end if;
  if cardinality(selected_choices) > jsonb_array_length(q.options)
    or cardinality(selected_choices) <> cardinality(array(select distinct choice from unnest(selected_choices) as choices(choice)))
    or exists(select 1 from unnest(selected_choices) as choices(choice) where choice < 0 or choice >= jsonb_array_length(q.options)) then
    raise exception 'Select distinct available choices.' using errcode = '22023';
  end if;
  select qq.points into qpoints from public.quiz_questions qq where qq.quiz_id = a.quiz_id and qq.question_id = q.id;
  selected_choices := array(select choice from unnest(selected_choices) as choices(choice) order by choice);
  correct := selected_choices = q.answer_indices;
  insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, selected_indices, is_correct, points_awarded, response_text, manual_points_awarded, teacher_feedback)
  values (a.id, q.id, null, selected_choices, correct, case when correct then qpoints else 0 end, null, null, null)
  on conflict (attempt_id, question_id) do update set selected_index = null, selected_indices = excluded.selected_indices,
    is_correct = excluded.is_correct, points_awarded = excluded.points_awarded, response_text = null,
    manual_points_awarded = null, teacher_feedback = null, answered_at = now();
end;
$$;

create or replace function public.save_quiz_attempt_answer(
  target_attempt uuid, target_question uuid, selected_choice integer, written_response text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; q public.question_bank%rowtype; qpoints numeric; quiz_class uuid; response_value text; exact_match_score numeric;
begin
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> (select auth.uid()) then raise exception 'Quiz attempt not found.' using errcode = '42501'; end if;
  if a.status <> 'in_progress' then raise exception 'This quiz attempt is no longer open.' using errcode = '23514'; end if;
  if now() > a.ends_at then raise exception 'The quiz time limit has ended.' using errcode = '23514'; end if;
  select c.class_id into quiz_class from public.quizzes c where c.id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(quiz_class) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  select b.* into q from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id
    where qq.quiz_id = a.quiz_id and qq.question_id = target_question;
  if not found then raise exception 'Question does not belong to this quiz.' using errcode = '22023'; end if;
  if q.question_type = 'multiple_select' then raise exception 'Use the multiple-select answer function for this question.' using errcode = '22023'; end if;
  select qq.points into qpoints from public.quiz_questions qq where qq.quiz_id = a.quiz_id and qq.question_id = target_question;
  if selected_choice is null and nullif(trim(coalesce(written_response,'')), '') is null then
    delete from public.quiz_attempt_answers aa where aa.attempt_id = a.id and aa.question_id = q.id;
    return;
  end if;
  if q.question_type in ('multiple_choice','true_false') then
    if written_response is not null or selected_choice < 0 or selected_choice >= jsonb_array_length(q.options) then
      raise exception 'Choose an available answer.' using errcode = '22023';
    end if;
    insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, selected_indices, is_correct, points_awarded, response_text, manual_points_awarded, teacher_feedback)
    values (a.id, q.id, selected_choice, null, selected_choice = q.answer_index,
      case when selected_choice = q.answer_index then qpoints else 0 end, null, null, null)
    on conflict (attempt_id, question_id) do update set selected_index = excluded.selected_index, selected_indices = null,
      is_correct = excluded.is_correct, points_awarded = excluded.points_awarded, response_text = null,
      manual_points_awarded = null, teacher_feedback = null, answered_at = now();
  elsif q.question_type = 'short_answer' then
    response_value := nullif(trim(coalesce(written_response,'')), '');
    if selected_choice is not null or response_value is null or length(response_value) > 20000 then
      raise exception 'Enter a written response of up to 20,000 characters.' using errcode = '22023';
    end if;
    if q.auto_grade_exact then exact_match_score := case when lower(trim(response_value)) = lower(trim(q.expected_response)) then qpoints else 0 end;
    else exact_match_score := null; end if;
    insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, selected_indices, is_correct, points_awarded, response_text, manual_points_awarded, teacher_feedback)
    values (a.id, q.id, null, null, null, null, response_value, exact_match_score, null)
    on conflict (attempt_id, question_id) do update set selected_index = null, selected_indices = null, is_correct = null,
      points_awarded = null, response_text = excluded.response_text, manual_points_awarded = excluded.manual_points_awarded,
      teacher_feedback = null, answered_at = now();
  end if;
end;
$$;

revoke all on function public.validate_question_bank_entry() from public;
revoke all on function public.validate_quiz_question() from public;
revoke all on function public.save_quiz_attempt_answer(uuid,uuid,integer,text) from public, anon;
revoke all on function public.get_quiz_attempt_questions(uuid) from public, anon;
revoke all on function public.save_quiz_attempt_multi_answer(uuid,uuid,integer[]) from public, anon;
grant execute on function public.get_quiz_attempt_questions(uuid) to authenticated;
grant execute on function public.save_quiz_attempt_answer(uuid,uuid,integer,text) to authenticated;
grant execute on function public.save_quiz_attempt_multi_answer(uuid,uuid,integer[]) to authenticated;
