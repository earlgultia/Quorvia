-- Step 28: prevent edits to question-bank entries used by published assessments.
-- Run after steps 12 and 17.

create or replace function public.guard_published_question_bank_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Serialize question edits with concurrent assessment publication.
  perform q.id
  from public.quiz_questions qq
  join public.quizzes q on q.id = qq.quiz_id
  where qq.question_id = old.id
  order by q.id
  for update of q;

  if exists (
    select 1
    from public.quiz_questions qq
    join public.quizzes q on q.id = qq.quiz_id
    where qq.question_id = old.id
      and (q.published_at is not null or exists (
        select 1 from public.quiz_attempts a where a.quiz_id = q.id
      ))
  ) then
    raise exception 'This question is used by a published assessment or one with attempt history. Create a new question to preserve assessment records.'
      using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists question_bank_guard_published on public.question_bank;
create trigger question_bank_guard_published
before update or delete on public.question_bank
for each row execute function public.guard_published_question_bank_entry();

revoke all on function public.guard_published_question_bank_entry() from public;
