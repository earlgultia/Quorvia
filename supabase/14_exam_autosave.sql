-- Step 14: server-side answer autosave, resumable attempts, and per-attempt question order.
-- Run after steps 12 and 13.
alter table public.quizzes add column if not exists shuffle_questions boolean not null default false;

create or replace function public.save_quiz_attempt_answer(
  target_attempt uuid, target_question uuid, selected_choice integer, written_response text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; q public.question_bank%rowtype; qpoints numeric; quiz_class uuid; response_value text;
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
  select qq.points into qpoints from public.quiz_questions qq where qq.quiz_id = a.quiz_id and qq.question_id = target_question;
  if selected_choice is null and nullif(trim(coalesce(written_response,'')), '') is null then
    delete from public.quiz_attempt_answers aa where aa.attempt_id = a.id and aa.question_id = q.id;
    return;
  end if;
  if q.question_type = 'multiple_choice' then
    if written_response is not null or selected_choice < 0 or selected_choice >= jsonb_array_length(q.options) then raise exception 'Choose an available answer.' using errcode = '22023'; end if;
    insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, is_correct, points_awarded, response_text, manual_points_awarded, teacher_feedback)
    values (a.id, q.id, selected_choice, selected_choice = q.answer_index, case when selected_choice = q.answer_index then qpoints else 0 end, null, null, null)
    on conflict (attempt_id, question_id) do update set selected_index = excluded.selected_index, is_correct = excluded.is_correct,
      points_awarded = excluded.points_awarded, response_text = null, manual_points_awarded = null, teacher_feedback = null, answered_at = now();
  elsif q.question_type = 'short_answer' then
    response_value := nullif(trim(coalesce(written_response,'')), '');
    if selected_choice is not null or response_value is null or length(response_value) > 20000 then raise exception 'Enter a written response of up to 20,000 characters.' using errcode = '22023'; end if;
    insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, is_correct, points_awarded, response_text, manual_points_awarded, teacher_feedback)
    values (a.id, q.id, null, null, null, response_value, null, null)
    on conflict (attempt_id, question_id) do update set selected_index = null, is_correct = null, points_awarded = null,
      response_text = excluded.response_text, manual_points_awarded = null, teacher_feedback = null, answered_at = now();
  end if;
end;
$$;

create or replace function public.get_quiz_attempt_questions(target_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; q public.quizzes%rowtype; result jsonb;
begin
  select * into a from public.quiz_attempts where id = target_attempt;
  if not found or a.student_id <> (select auth.uid()) or a.status <> 'in_progress' then raise exception 'Quiz attempt is unavailable.' using errcode = '42501'; end if;
  select * into q from public.quizzes where id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  select jsonb_agg(jsonb_build_object('question_id', b.id, 'question_type', qq.question_type, 'prompt', b.prompt,
    'options', b.options, 'points', qq.points, 'position', qq.position,
    'selected_index', aa.selected_index, 'response_text', aa.response_text)
    order by case when q.shuffle_questions then md5(a.id::text || b.id::text) end,
      case when not q.shuffle_questions then qq.position end)
  into result from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id
    left join public.quiz_attempt_answers aa on aa.attempt_id = a.id and aa.question_id = b.id
    where qq.quiz_id = a.quiz_id;
  return coalesce(result, '[]'::jsonb);
end;
$$;

create or replace function public.submit_quiz_attempt(target_attempt uuid, submitted_answers jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; q public.quizzes%rowtype; item jsonb; pending_count integer; answer_count integer; total numeric;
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
    perform public.save_quiz_attempt_answer(a.id, (item ->> 'question_id')::uuid,
      (item ->> 'selected_index')::integer, item ->> 'response_text');
  end loop;
  select count(*) filter (where aa.response_text is not null and aa.manual_points_awarded is null), count(*),
    coalesce(sum(coalesce(aa.points_awarded, aa.manual_points_awarded, 0)),0)
  into pending_count, answer_count, total from public.quiz_attempt_answers aa where aa.attempt_id = a.id;
  update public.quiz_attempts set status = case when pending_count > 0 then 'needs_grading' else 'submitted' end,
    submitted_at = now(), score = total where id = a.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'quiz_attempt_submitted', 'quiz_attempt', a.id,
    jsonb_build_object('quiz_id',q.id,'score',total,'max_score',a.max_score,'answered',answer_count,'pending_manual',pending_count));
  return jsonb_build_object('status',case when pending_count > 0 then 'needs_grading' else 'submitted' end,
    'score',total,'max_score',a.max_score,'answered',answer_count,'pending_manual',pending_count);
end;
$$;

revoke all on function public.save_quiz_attempt_answer(uuid,uuid,integer,text) from public;
revoke all on function public.get_quiz_attempt_questions(uuid) from public;
revoke all on function public.submit_quiz_attempt(uuid,jsonb) from public;
grant execute on function public.save_quiz_attempt_answer(uuid,uuid,integer,text) to authenticated;
grant execute on function public.get_quiz_attempt_questions(uuid) to authenticated;
grant execute on function public.submit_quiz_attempt(uuid,jsonb) to authenticated;
