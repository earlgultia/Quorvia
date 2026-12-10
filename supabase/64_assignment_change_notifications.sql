-- Step 64: notify enrolled students when published assignments change or reopen.
-- Run after steps 26 and 62. Realtime classwork refresh also needs step 43.

create or replace function public.create_class_content_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_type text;
  event_title text;
  event_key text;
begin
  if tg_table_name = 'class_posts' then
    if new.published_at > now() or (tg_op = 'UPDATE' and old.published_at <= now()) then return new; end if;
    event_type := 'announcement';
    event_title := new.title;
    event_key := 'post:' || new.id::text;
    perform public.notify_class_students(new.class_id, event_type, event_title, 'New class announcement', event_key);
  elsif tg_table_name = 'assignments' then
    if new.published_at is null or new.published_at > now() or new.assigned_at > now() or new.archived_at is not null then return new; end if;

    if tg_op = 'UPDATE' and old.archived_at is not null and new.archived_at is null then
      event_type := 'assignment';
      event_title := new.title;
      event_key := 'assignment:' || new.id::text || ':reopened:' || clock_timestamp()::text;
      perform public.notify_class_students(new.class_id, event_type, event_title, 'A closed assignment is available again', event_key);
      return new;
    end if;

    if tg_op = 'UPDATE' and old.published_at is not null and old.published_at <= now() then
      if old.topic_id is not distinct from new.topic_id
        and old.title is not distinct from new.title
        and old.instructions is not distinct from new.instructions
        and old.description is not distinct from new.description
        and old.max_points is not distinct from new.max_points
        and old.assigned_at is not distinct from new.assigned_at
        and old.due_at is not distinct from new.due_at
        and old.submission_type is not distinct from new.submission_type
        and old.late_policy is not distinct from new.late_policy
        and old.allow_resubmission is not distinct from new.allow_resubmission then
        return new;
      end if;
      event_type := 'assignment';
      event_title := new.title;
      event_key := 'assignment:' || new.id::text || ':updated:' || clock_timestamp()::text;
      perform public.notify_class_students(new.class_id, event_type, event_title, 'Assignment details were updated', event_key);
      return new;
    end if;

    event_type := 'assignment';
    event_title := new.title;
    event_key := 'assignment:' || new.id::text;
    perform public.notify_class_students(new.class_id, event_type, event_title, 'A new assignment is available', event_key);
  elsif tg_table_name = 'quizzes' then
    if new.published_at is null or new.archived_at is not null then return new; end if;
    if tg_op = 'UPDATE' and old.published_at is not null and old.archived_at is not null and new.archived_at is null then
      event_key := 'assessment:' || new.id::text || ':reopened:' || clock_timestamp()::text;
    elsif tg_op = 'UPDATE' and old.published_at is not null then return new;
    else event_key := 'assessment:' || new.id::text || ':' || new.published_at::text;
    end if;
    event_type := 'assessment';
    event_title := new.title;
    perform public.notify_class_students(new.class_id, event_type, event_title, 'A new ' || new.activity_type || ' is available', event_key);
  end if;
  return new;
end;
$$;

revoke all on function public.create_class_content_notification() from public, anon, authenticated;

drop trigger if exists assignments_notify_students on public.assignments;
create trigger assignments_notify_students
  after insert or update of published_at, archived_at, topic_id, title, instructions, description,
    max_points, assigned_at, due_at, submission_type, late_policy, allow_resubmission
  on public.assignments
  for each row execute function public.create_class_content_notification();
