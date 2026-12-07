-- Step 26: in-app notifications for published class work and released grades.
-- Run after steps 8, 11, 12, and 21.

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  notification_type text not null check (notification_type in ('announcement', 'assignment', 'assessment', 'grade')),
  title text not null check (length(trim(title)) between 1 and 180),
  message text not null default '' check (length(message) <= 500),
  event_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (recipient_id, event_key)
);
create index if not exists user_notifications_recipient_recent_idx
  on public.user_notifications(recipient_id, created_at desc);

alter table public.user_notifications enable row level security;
revoke all on public.user_notifications from anon, authenticated;
grant select on public.user_notifications to authenticated;
grant update (read_at) on public.user_notifications to authenticated;

drop policy if exists "Users read own notifications" on public.user_notifications;
create policy "Users read own notifications" on public.user_notifications
  for select to authenticated using (recipient_id = (select auth.uid()));
drop policy if exists "Users mark own notifications read" on public.user_notifications;
create policy "Users mark own notifications read" on public.user_notifications
  for update to authenticated using (recipient_id = (select auth.uid()) and read_at is null)
  with check (recipient_id = (select auth.uid()) and read_at is not null);

create or replace function public.notify_class_students(
  target_class uuid,
  target_type text,
  target_title text,
  target_message text,
  target_key text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  select e.student_id, target_class, target_type, left(target_title, 180), left(coalesce(target_message, ''), 500), target_key
  from public.class_enrollments e
  join public.profiles p on p.id = e.student_id and p.is_active
  where e.class_id = target_class and e.status = 'enrolled'
  on conflict (recipient_id, event_key) do nothing;
$$;
revoke all on function public.notify_class_students(uuid, text, text, text, text) from public, anon, authenticated;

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
    if new.archived_at is not null or new.published_at > now() then return new; end if;
    if tg_op = 'UPDATE' and old.archived_at is null and new.archived_at is not null then return new; end if;
    if tg_op = 'UPDATE' and old.published_at <= now() then return new; end if;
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

drop trigger if exists class_posts_notify_students on public.class_posts;
create trigger class_posts_notify_students after insert or update of published_at on public.class_posts
  for each row execute function public.create_class_content_notification();
drop trigger if exists assignments_notify_students on public.assignments;
create trigger assignments_notify_students after insert or update of published_at, archived_at on public.assignments
  for each row execute function public.create_class_content_notification();
drop trigger if exists quizzes_notify_students on public.quizzes;
create trigger quizzes_notify_students after insert or update of published_at, archived_at on public.quizzes
  for each row execute function public.create_class_content_notification();

create or replace function public.notify_student_of_published_grade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  values (new.student_id, new.class_id, 'grade', 'Grade released', 'Your class grade is ready to view.',
          'grade:' || new.class_id::text || ':' || new.published_at::text)
  on conflict (recipient_id, event_key) do nothing;
  return new;
end;
$$;
drop trigger if exists class_published_grades_notify_student on public.class_published_grades;
create trigger class_published_grades_notify_student after insert or update of published_at on public.class_published_grades
  for each row execute function public.notify_student_of_published_grade();
