-- Step 29: refuse to return assessment questions after an attempt deadline.
-- Run after steps 14 and 18.

create or replace function public.get_quiz_attempt_questions(target_attempt uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.quiz_attempts%rowtype;
  q public.quizzes%rowtype;
  result jsonb;
  caller uuid := (select auth.uid());
begin
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> caller or a.status <> 'in_progress' then
    raise exception 'Quiz attempt is unavailable.' using errcode = '42501';
  end if;
  if a.ends_at <= now() then
    raise exception 'This attempt has expired. Reload the class to finalize saved answers.' using errcode = '23514';
  end if;

  select * into q from public.quizzes where id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then
    raise exception 'You are no longer enrolled in this class.' using errcode = '42501';
  end if;

  select jsonb_agg(jsonb_build_object('question_id', b.id, 'question_type', qq.question_type, 'prompt', b.prompt,
    'options', b.options, 'points', qq.points, 'position', qq.position,
    'selected_index', aa.selected_index, 'response_text', aa.response_text)
    order by case when q.shuffle_questions then md5(a.id::text || b.id::text) end,
      case when not q.shuffle_questions then qq.position end)
  into result from public.quiz_questions qq
  join public.question_bank b on b.id = qq.question_id
  left join public.quiz_attempt_answers aa on aa.attempt_id = a.id and aa.question_id = b.id
  where qq.quiz_id = a.quiz_id;

  return coalesce(result, '[]'::jsonb);
end;
$$;

revoke all on function public.get_quiz_attempt_questions(uuid) from public, anon;
grant execute on function public.get_quiz_attempt_questions(uuid) to authenticated;
