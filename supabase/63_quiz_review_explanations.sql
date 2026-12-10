-- Step 63: show teacher-authored question explanations only after answer reviews are released.
-- Run after step 45.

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
    'explanation', nullif(btrim(b.explanation), ''),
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

revoke all on function public.get_student_quiz_attempt_review(uuid) from public, anon;
grant execute on function public.get_student_quiz_attempt_review(uuid) to authenticated;
