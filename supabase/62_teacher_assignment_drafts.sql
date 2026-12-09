-- Step 62: teacher-only assignment drafts and safe publishing.
-- Apply after steps 11, 26, and 61.

alter table public.assignments
  alter column published_at drop not null;

-- Student-facing submission paths must reject unpublished assignment drafts.
create or replace function public.guard_assignment_submission_window()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assignment_row public.assignments%rowtype;
begin
  if tg_op = 'UPDATE' and new.submitted_at is not distinct from old.submitted_at then
    return new;
  end if;

  select * into assignment_row
  from public.assignments
  where id = new.assignment_id;

  if not found then
    raise exception 'Assignment not found.' using errcode = '22023';
  end if;
  if assignment_row.published_at is null or assignment_row.published_at > now() then
    raise exception 'This assignment has not been published.' using errcode = '22023';
  end if;
  if assignment_row.archived_at is not null then
    raise exception 'This assignment is closed.' using errcode = '22023';
  end if;
  if now() < assignment_row.assigned_at then
    raise exception 'This assignment is not open yet.' using errcode = '23514';
  end if;
  if now() > assignment_row.due_at and assignment_row.late_policy = 'reject_late' then
    raise exception 'The due date has passed and late work is not accepted.' using errcode = '23514';
  end if;

  return new;
end;
$$;
revoke all on function public.guard_assignment_submission_window() from public, anon, authenticated;

-- Do not notify students when a teacher saves a draft or schedules future work.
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
    if tg_op = 'UPDATE' and old.archived_at is null and new.archived_at is not null then return new; end if;
    if tg_op = 'UPDATE' and old.published_at is not null and old.published_at <= now() then return new; end if;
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

