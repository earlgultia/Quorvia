-- Step 67: suppress early alerts for scheduled quizzes/exams and catch them up after opening.
-- Run after steps 26, 64, and 65. Student feeds call the catch-up RPC when they load.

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
    if new.published_at is null or new.opens_at > now() or new.archived_at is not null then return new; end if;
    if tg_op = 'UPDATE' and old.published_at is not null and old.archived_at is not null and new.archived_at is null then
      event_key := 'assessment:' || new.id::text || ':reopened:' || clock_timestamp()::text;
    elsif tg_op = 'UPDATE' and old.published_at is not null then
      return new;
    else
      event_key := 'assessment:' || new.id::text || ':' || new.published_at::text;
    end if;
    event_type := 'assessment';
    event_title := new.title;
    perform public.notify_class_students(new.class_id, event_type, event_title, 'A new ' || new.activity_type || ' is available', event_key);
  end if;
  return new;
end;
$$;

revoke all on function public.create_class_content_notification() from public, anon, authenticated;

drop trigger if exists quizzes_notify_students on public.quizzes;
create trigger quizzes_notify_students
  after insert or update of published_at, archived_at, opens_at on public.quizzes
  for each row execute function public.create_class_content_notification();

-- Remove premature alerts created by the earlier publish-time trigger for assessments that are still scheduled.
delete from public.user_notifications n
using public.quizzes q
where n.class_id = q.class_id
  and n.notification_type = 'assessment'
  and q.published_at is not null
  and q.archived_at is null
  and q.opens_at > now()
  and n.event_key like 'assessment:' || q.id::text || ':%';

create or replace function public.sync_due_assessment_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  inserted_count integer := 0;
begin
  if caller is null or not exists (
    select 1 from public.profiles p
    where p.id = caller and p.role = 'student'::public.app_role and p.is_active
  ) then
    raise exception 'An active student account is required.' using errcode = '42501';
  end if;

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  select caller, q.class_id, 'assessment', left(q.title, 180),
    'A new ' || q.activity_type || ' is available', 'assessment:' || q.id::text || ':opened:' || q.opens_at::text
  from public.quizzes q
  where q.published_at is not null and q.archived_at is null and q.opens_at <= now()
    and exists (
      select 1 from public.class_enrollments e
      where e.class_id = q.class_id and e.student_id = caller and e.status = 'enrolled'
        and e.enrolled_at <= greatest(q.opens_at, q.published_at)
    )
    and not exists (
      select 1 from public.user_notifications n
      where n.recipient_id = caller and n.class_id = q.class_id
        and n.event_key like 'assessment:' || q.id::text || ':%'
    )
  on conflict (recipient_id, event_key) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke all on function public.sync_due_assessment_notifications() from public, anon;
grant execute on function public.sync_due_assessment_notifications() to authenticated;
