-- Step 17: lock published assessment definitions and preserve attempt history.
-- Run after steps 12–16.

create or replace function public.guard_published_quiz_definition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.quiz_attempts a where a.quiz_id = old.id) then
      raise exception 'A quiz with student attempts cannot be deleted. Archive it instead.' using errcode = '23514';
    end if;
    return old;
  end if;

  if old.published_at is not null and (
    new.class_id is distinct from old.class_id
    or new.activity_type is distinct from old.activity_type
    or new.topic_id is distinct from old.topic_id
    or new.author_id is distinct from old.author_id
    or new.title is distinct from old.title
    or new.instructions is distinct from old.instructions
    or new.opens_at is distinct from old.opens_at
    or new.closes_at is distinct from old.closes_at
    or new.time_limit_minutes is distinct from old.time_limit_minutes
    or new.attempts_allowed is distinct from old.attempts_allowed
    or new.shuffle_questions is distinct from old.shuffle_questions
    or new.published_at is distinct from old.published_at
  ) then
    raise exception 'Published assessment settings are locked. Archive it and create a new assessment.' using errcode = '23514';
  end if;

  if old.published_at is null and new.published_at is not null
     and not exists (select 1 from public.quiz_questions qq where qq.quiz_id = new.id) then
    raise exception 'Add at least one question before publishing this assessment.' using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function public.guard_published_quiz_questions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare target_quiz uuid; quiz_published_at timestamptz;
begin
  if tg_op = 'UPDATE' and new.quiz_id is distinct from old.quiz_id then
    raise exception 'A question cannot be moved between assessments.' using errcode = '23514';
  end if;

  target_quiz := case when tg_op = 'DELETE' then old.quiz_id else new.quiz_id end;
  select q.published_at into quiz_published_at
  from public.quizzes q where q.id = target_quiz for update;

  -- The parent assessment may already be deleting as part of a class or quiz cascade.
  if not found then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if quiz_published_at is not null
     or exists (select 1 from public.quiz_attempts a where a.quiz_id = target_quiz) then
    raise exception 'Questions in a published assessment are locked. Create a new assessment to change its questions.' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists quizzes_guard_published_definition on public.quizzes;
create trigger quizzes_guard_published_definition
before update or delete on public.quizzes
for each row execute function public.guard_published_quiz_definition();

drop trigger if exists quiz_questions_guard_published on public.quiz_questions;
create trigger quiz_questions_guard_published
before insert or update or delete on public.quiz_questions
for each row execute function public.guard_published_quiz_questions();

revoke all on function public.guard_published_quiz_definition() from public;
revoke all on function public.guard_published_quiz_questions() from public;
