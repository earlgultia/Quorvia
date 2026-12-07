-- Step 33: optionally auto-grade written responses by case-insensitive exact match.
-- Run after steps 13, 16, and 18.

alter table public.question_bank
  add column if not exists auto_grade_exact boolean not null default false;
alter table public.question_bank drop constraint if exists question_bank_autograde_expected_check;
alter table public.question_bank add constraint question_bank_autograde_expected_check check (
  not auto_grade_exact or (
    question_type = 'short_answer'
    and expected_response is not null
    and length(trim(expected_response)) > 0
  )
);

create or replace function public.save_quiz_attempt_answer(
  target_attempt uuid,
  target_question uuid,
  selected_choice integer,
  written_response text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_row public.quiz_attempts%rowtype;
  question_row public.question_bank%rowtype;
  question_points numeric;
  quiz_class uuid;
  response_value text;
  exact_match_score numeric;
begin
  select * into attempt_row from public.quiz_attempts where id = target_attempt for update;
  if not found or attempt_row.student_id <> (select auth.uid()) then
    raise exception 'Quiz attempt not found.' using errcode = '42501';
  end if;
  if attempt_row.status <> 'in_progress' then raise exception 'This quiz attempt is no longer open.' using errcode = '23514'; end if;
  if now() > attempt_row.ends_at then raise exception 'The quiz time limit has ended.' using errcode = '23514'; end if;

  select q.class_id into quiz_class from public.quizzes q where q.id = attempt_row.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(quiz_class) then
    raise exception 'You are no longer enrolled in this class.' using errcode = '42501';
  end if;

  select b.* into question_row
  from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id
  where qq.quiz_id = attempt_row.quiz_id and qq.question_id = target_question;
  if not found then raise exception 'Question does not belong to this quiz.' using errcode = '22023'; end if;
  select qq.points into question_points from public.quiz_questions qq
    where qq.quiz_id = attempt_row.quiz_id and qq.question_id = target_question;

  if selected_choice is null and nullif(trim(coalesce(written_response, '')), '') is null then
    delete from public.quiz_attempt_answers aa where aa.attempt_id = attempt_row.id and aa.question_id = question_row.id;
    return;
  end if;

  if question_row.question_type in ('multiple_choice', 'true_false') then
    if written_response is not null or selected_choice < 0 or selected_choice >= jsonb_array_length(question_row.options) then
      raise exception 'Choose an available answer.' using errcode = '22023';
    end if;
    insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, is_correct, points_awarded, response_text, manual_points_awarded, teacher_feedback)
    values (attempt_row.id, question_row.id, selected_choice, selected_choice = question_row.answer_index,
      case when selected_choice = question_row.answer_index then question_points else 0 end, null, null, null)
    on conflict (attempt_id, question_id) do update set selected_index = excluded.selected_index,
      is_correct = excluded.is_correct, points_awarded = excluded.points_awarded, response_text = null,
      manual_points_awarded = null, teacher_feedback = null, answered_at = now();
  elsif question_row.question_type = 'short_answer' then
    response_value := nullif(trim(coalesce(written_response, '')), '');
    if selected_choice is not null or response_value is null or length(response_value) > 20000 then
      raise exception 'Enter a written response of up to 20,000 characters.' using errcode = '22023';
    end if;
    if question_row.auto_grade_exact then
      exact_match_score := case when lower(trim(response_value)) = lower(trim(question_row.expected_response)) then question_points else 0 end;
    else
      exact_match_score := null;
    end if;
    insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, is_correct, points_awarded, response_text, manual_points_awarded, teacher_feedback)
    values (attempt_row.id, question_row.id, null, null, null, response_value, exact_match_score, null)
    on conflict (attempt_id, question_id) do update set selected_index = null, is_correct = null, points_awarded = null,
      response_text = excluded.response_text, manual_points_awarded = excluded.manual_points_awarded,
      teacher_feedback = null, answered_at = now();
  end if;
end;
$$;

revoke all on function public.save_quiz_attempt_answer(uuid,uuid,integer,text) from public, anon;
grant execute on function public.save_quiz_attempt_answer(uuid,uuid,integer,text) to authenticated;
