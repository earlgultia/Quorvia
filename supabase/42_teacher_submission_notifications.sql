-- Step 42: alert the assigned teacher when class work is submitted.
-- Run after steps 11, 12, and 26.

alter table public.user_notifications
  drop constraint if exists user_notifications_notification_type_check;
alter table public.user_notifications
  add constraint user_notifications_notification_type_check
  check (notification_type in ('announcement', 'assignment', 'assessment', 'grade', 'submission'));

create or replace function public.notify_teacher_of_assignment_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assignment_row record;
  student_name text;
begin
  if new.status <> 'submitted' then return new; end if;

  select a.title, a.class_id, c.teacher_id
  into assignment_row
  from public.assignments a
  join public.classes c on c.id = a.class_id
  where a.id = new.assignment_id;
  if not found then return new; end if;

  select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'A student')
  into student_name
  from public.profiles p
  where p.id = new.student_id;
  student_name := coalesce(student_name, 'A student');

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  select assignment_row.teacher_id, assignment_row.class_id, 'submission', 'New assignment submission',
    left(student_name || ' submitted ' || assignment_row.title || '.', 500),
    'assignment-submission:' || new.id::text || ':' || new.submitted_at::text
  where exists (
    select 1 from public.profiles p
    where p.id = assignment_row.teacher_id and p.role = 'teacher' and p.is_active
  )
  on conflict (recipient_id, event_key) do nothing;
  return new;
end;
$$;

drop trigger if exists assignment_submissions_notify_teacher on public.assignment_submissions;
create trigger assignment_submissions_notify_teacher
after insert or update of status, submitted_at on public.assignment_submissions
for each row execute function public.notify_teacher_of_assignment_submission();

create or replace function public.notify_teacher_of_assessment_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quiz_row record;
  student_name text;
begin
  if old.status <> 'in_progress' or new.status not in ('needs_grading', 'submitted') then return new; end if;

  select q.title, q.activity_type, q.class_id, c.teacher_id
  into quiz_row
  from public.quizzes q
  join public.classes c on c.id = q.class_id
  where q.id = new.quiz_id;
  if not found then return new; end if;

  select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'A student')
  into student_name
  from public.profiles p
  where p.id = new.student_id;
  student_name := coalesce(student_name, 'A student');

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  select quiz_row.teacher_id, quiz_row.class_id, 'submission',
    case when quiz_row.activity_type = 'exam' then 'New exam submission' else 'New quiz submission' end,
    left(student_name || ' submitted ' || quiz_row.title || '.', 500),
    'assessment-submission:' || new.id::text
  where exists (
    select 1 from public.profiles p
    where p.id = quiz_row.teacher_id and p.role = 'teacher' and p.is_active
  )
  on conflict (recipient_id, event_key) do nothing;
  return new;
end;
$$;

drop trigger if exists quiz_attempts_notify_teacher on public.quiz_attempts;
create trigger quiz_attempts_notify_teacher
after update of status on public.quiz_attempts
for each row execute function public.notify_teacher_of_assessment_submission();

revoke all on function public.notify_teacher_of_assignment_submission() from public, anon, authenticated;
revoke all on function public.notify_teacher_of_assessment_submission() from public, anon, authenticated;
