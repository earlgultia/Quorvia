-- Step 32: atomically create or update an unpublished quiz/exam draft.
-- Run after steps 13 and 17.

create or replace function public.save_quiz_draft(
  target_quiz uuid,
  target_class uuid,
  target_activity text,
  target_title text,
  target_instructions text,
  target_topic uuid,
  target_period uuid,
  target_opens timestamptz,
  target_closes timestamptz,
  target_time_limit integer,
  target_attempts integer,
  target_shuffle boolean,
  selected_question_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  admin_user boolean := public.is_active_admin();
  saved_id uuid;
  question_count integer;
begin
  if caller is null then raise exception 'Sign in to save an assessment draft.' using errcode = '28000'; end if;
  if not (admin_user or public.is_active_teacher_of(target_class)) then
    raise exception 'Only the assigned teacher or an active administrator can save this draft.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.classes c where c.id = target_class and c.is_active and c.archived_at is null) then
    raise exception 'Drafts can only be saved for active classes.' using errcode = '23514';
  end if;
  if target_activity not in ('quiz', 'exam') or length(trim(coalesce(target_title, ''))) not between 1 and 180
     or length(coalesce(target_instructions, '')) > 10000 or target_opens is null or target_closes <= target_opens
     or target_time_limit is null or target_time_limit not between 1 and 180
     or target_attempts is null or target_attempts not between 1 and 10 then
    raise exception 'Check the activity title, schedule, time limit, attempts, and instructions.' using errcode = '22023';
  end if;
  if target_topic is not null and not exists (
    select 1 from public.class_topics t where t.id = target_topic and t.class_id = target_class
  ) then raise exception 'The selected topic does not belong to this class.' using errcode = '23514'; end if;
  if target_period is not null and not exists (
    select 1 from public.classes c join public.semesters s on s.id = c.semester_id
    join public.grading_periods gp on gp.semester_id = s.id
    where c.id = target_class and gp.id = target_period
  ) then raise exception 'The selected grading period does not belong to this class.' using errcode = '23514'; end if;

  if selected_question_ids is null or cardinality(selected_question_ids) = 0 then
    raise exception 'Select at least one question for this assessment draft.' using errcode = '22023';
  end if;
  select count(*) into question_count
  from unnest(selected_question_ids) as chosen(question_id)
  join public.question_bank b on b.id = chosen.question_id and b.class_id = target_class
    and (admin_user or b.author_id = caller);
  if question_count <> cardinality(selected_question_ids) then
    raise exception 'One or more selected questions are unavailable for this class.' using errcode = '42501';
  end if;
  if question_count <> (select count(distinct question_id) from unnest(selected_question_ids) as chosen(question_id)) then
    raise exception 'A question can only be added once to an assessment.' using errcode = '22023';
  end if;

  if target_quiz is null then
    insert into public.quizzes(class_id, activity_type, topic_id, grading_period_id, author_id, title, instructions,
      opens_at, closes_at, time_limit_minutes, attempts_allowed, shuffle_questions, published_at)
    values (target_class, target_activity, target_topic, target_period, caller, trim(target_title), coalesce(target_instructions, ''),
      target_opens, target_closes, target_time_limit, target_attempts, coalesce(target_shuffle, false), null)
    returning id into saved_id;
  else
    select q.id into saved_id from public.quizzes q where q.id = target_quiz
      and q.class_id = target_class and q.published_at is null and q.archived_at is null
      and (q.author_id = caller or admin_user)
      and not exists (select 1 from public.quiz_attempts a where a.quiz_id = q.id)
      for update;
    if saved_id is null then
      raise exception 'This draft is unavailable, published, or has attempt history.' using errcode = '42501';
    end if;
    update public.quizzes set activity_type = target_activity, topic_id = target_topic, grading_period_id = target_period,
      title = trim(target_title), instructions = coalesce(target_instructions, ''), opens_at = target_opens,
      closes_at = target_closes, time_limit_minutes = target_time_limit, attempts_allowed = target_attempts,
      shuffle_questions = coalesce(target_shuffle, false)
    where id = saved_id;
    delete from public.quiz_questions qq where qq.quiz_id = saved_id;
  end if;

  insert into public.quiz_questions(quiz_id, question_id, question_type, position, points)
  select saved_id, b.id, b.question_type, (chosen.ordinality - 1)::integer, b.points
  from unnest(selected_question_ids) with ordinality as chosen(question_id, ordinality)
  join public.question_bank b on b.id = chosen.question_id and b.class_id = target_class;

  return saved_id;
end;
$$;

revoke all on function public.save_quiz_draft(uuid,uuid,text,text,text,uuid,uuid,timestamptz,timestamptz,integer,integer,boolean,uuid[]) from public, anon;
grant execute on function public.save_quiz_draft(uuid,uuid,text,text,text,uuid,uuid,timestamptz,timestamptz,integer,integer,boolean,uuid[]) to authenticated;
