-- Step 46: notify enrolled students when quiz/exam answer reviews are released.
-- Run after steps 26 and 45.

create or replace function public.notify_students_of_quiz_answer_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.results_released_at is not null or new.results_released_at is null then
    return new;
  end if;

  perform public.notify_class_students(
    new.class_id,
    'assessment',
    new.title,
    'Answer reviews are available for your completed attempt.',
    'assessment-review:' || new.id::text || ':' || new.results_released_at::text
  );
  return new;
end;
$$;

drop trigger if exists quizzes_answer_review_notify_students on public.quizzes;
create trigger quizzes_answer_review_notify_students
after update of results_released_at on public.quizzes
for each row execute function public.notify_students_of_quiz_answer_review();

revoke all on function public.notify_students_of_quiz_answer_review() from public, anon, authenticated;
