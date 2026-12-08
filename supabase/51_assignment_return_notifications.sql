-- Step 51: notify a student when a teacher returns a grade or feedback for an assignment.
-- Run after step 26.

create or replace function public.notify_student_of_returned_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assignment_row record;
begin
  if new.status <> 'returned' or new.returned_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.status = 'returned'
     and old.returned_at is not distinct from new.returned_at then
    return new;
  end if;

  select a.title, a.class_id
    into assignment_row
  from public.assignments a
  where a.id = new.assignment_id;
  if not found then
    return new;
  end if;

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  select new.student_id, assignment_row.class_id, 'assignment', 'Assignment graded',
    left('Your work for ' || assignment_row.title || ' was graded and returned.', 500),
    'assignment-return:' || new.id::text || ':' || extract(epoch from new.returned_at)::text
  where exists (
    select 1 from public.profiles p
    where p.id = new.student_id and p.role = 'student'::public.app_role and p.is_active
  )
  on conflict (recipient_id, event_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_student_of_returned_assignment() from public, anon, authenticated;

drop trigger if exists assignment_return_notify_student on public.assignment_submissions;
create trigger assignment_return_notify_student
  after insert or update of status, returned_at on public.assignment_submissions
  for each row execute function public.notify_student_of_returned_assignment();
