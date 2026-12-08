-- Step 44: protect assignment and grade history after a student submits.
-- Teachers may still archive or reopen an assignment; its grading rules and
-- published content cannot be changed once a submission exists.

create or replace function public.lock_assignment_details_after_submission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.assignment_submissions s where s.assignment_id = old.id
  ) and (
    new.class_id is distinct from old.class_id
    or new.topic_id is distinct from old.topic_id
    or new.grading_period_id is distinct from old.grading_period_id
    or new.author_id is distinct from old.author_id
    or new.title is distinct from old.title
    or new.instructions is distinct from old.instructions
    or new.description is distinct from old.description
    or new.max_points is distinct from old.max_points
    or new.assigned_at is distinct from old.assigned_at
    or new.due_at is distinct from old.due_at
    or new.submission_type is distinct from old.submission_type
    or new.late_policy is distinct from old.late_policy
    or new.allow_resubmission is distinct from old.allow_resubmission
    or new.published_at is distinct from old.published_at
  ) then
    raise exception 'Assignment details are locked because students have submitted work. You can still close or reopen the assignment.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists assignments_lock_details_after_submission on public.assignments;
create trigger assignments_lock_details_after_submission
before update on public.assignments
for each row execute function public.lock_assignment_details_after_submission();

revoke all on function public.lock_assignment_details_after_submission() from public, anon, authenticated;
