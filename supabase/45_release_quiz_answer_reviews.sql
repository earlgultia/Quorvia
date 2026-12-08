-- Step 45: teacher-controlled release of completed quiz/exam answer reviews.
-- Run after steps 12-14 and 34-35.

alter table public.quizzes
  add column if not exists results_released_at timestamptz;

create or replace function public.set_quiz_results_released(target_quiz uuid, release_results boolean)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_class uuid;
  quiz_published timestamptz;
  release_time timestamptz;
begin
  select q.class_id, q.published_at into target_class, quiz_published
  from public.quizzes q where q.id = target_quiz for update;

  if not found or quiz_published is null then
    raise exception 'Only a published assessment can release answer reviews.' using errcode = '22023';
  end if;
  if not public.is_active_admin() and not public.is_active_teacher_of(target_class) then
    raise exception 'You are not authorized to release this assessment review.' using errcode = '42501';
  end if;
  if release_results and not exists (
    select 1 from public.quiz_attempts a where a.quiz_id = target_quiz and a.status <> 'in_progress'
  ) then
    raise exception 'Wait until at least one student has submitted an attempt.' using errcode = '23514';
  end if;
  if release_results and exists (
    select 1 from public.quiz_attempts a where a.quiz_id = target_quiz and a.status = 'needs_grading'
  ) then
    raise exception 'Grade all written responses before releasing answer reviews.' using errcode = '23514';
  end if;

  update public.quizzes q
  set results_released_at = case when release_results then coalesce(q.results_released_at, now()) else null end
  where q.id = target_quiz
  returning q.results_released_at into release_time;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (
    (select auth.uid()),
    case when release_results then 'quiz_answer_review_released' else 'quiz_answer_review_hidden' end,
    'quiz', target_quiz,
    jsonb_build_object('released', release_results, 'results_released_at', release_time)
  );
  return release_time;
end;
$$;

create or replace function public.get_student_quiz_attempt_review(target_attempt uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_row public.quiz_attempts%rowtype;
  released_at timestamptz;
  review_rows jsonb;
begin
  select a.* into attempt_row
  from public.quiz_attempts a
  where a.id = target_attempt and a.student_id = (select auth.uid());

  if not found or attempt_row.status = 'in_progress' then
    raise exception 'Submitted assessment review is unavailable.' using errcode = '42501';
  end if;

  select q.results_released_at into released_at
  from public.quizzes q where q.id = attempt_row.quiz_id;

  if released_at is null then
    return jsonb_build_object('released', false, 'released_at', null, 'questions', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'question_id', b.id,
    'prompt', b.prompt,
    'question_type', b.question_type,
    'options', b.options,
    'student_selected_index', aa.selected_index,
    'student_selected_indices', aa.selected_indices,
    'student_response', aa.response_text,
    'correct_indices', case
      when b.question_type in ('multiple_choice', 'true_false') then jsonb_build_array(b.answer_index)
      when b.question_type = 'multiple_select' then to_jsonb(b.answer_indices)
      else null
    end,
    'accepted_response', case
      when b.question_type = 'numeric' or (b.question_type = 'short_answer' and b.auto_grade_exact) then b.expected_response
      else null
    end,
    'is_correct', aa.is_correct,
    'points', qq.points,
    'points_awarded', coalesce(aa.manual_points_awarded, aa.points_awarded),
    'teacher_feedback', aa.teacher_feedback
  ) order by qq.position), '[]'::jsonb)
  into review_rows
  from public.quiz_questions qq
  join public.question_bank b on b.id = qq.question_id
  left join public.quiz_attempt_answers aa on aa.attempt_id = attempt_row.id and aa.question_id = b.id
  where qq.quiz_id = attempt_row.quiz_id;

  return jsonb_build_object('released', true, 'released_at', released_at, 'questions', review_rows);
end;
$$;

revoke all on function public.set_quiz_results_released(uuid, boolean) from public, anon;
revoke all on function public.get_student_quiz_attempt_review(uuid) from public, anon;
grant execute on function public.set_quiz_results_released(uuid, boolean) to authenticated;
grant execute on function public.get_student_quiz_attempt_review(uuid) to authenticated;
