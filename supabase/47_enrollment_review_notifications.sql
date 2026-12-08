-- Step 47: notify students when a teacher approves or declines their class request,
-- and publish enrollment changes so an open student class list can refresh.
-- Run after steps 26, 37, and 43.

alter table public.user_notifications
  drop constraint if exists user_notifications_notification_type_check;
alter table public.user_notifications
  add constraint user_notifications_notification_type_check
  check (notification_type in ('announcement', 'assignment', 'assessment', 'grade', 'submission', 'enrollment'));

create or replace function public.notify_student_enrollment_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare class_name text;
begin
  if old.status <> 'pending' or new.status not in ('enrolled', 'rejected') then
    return new;
  end if;

  select c.name into class_name
  from public.classes c
  where c.id = new.class_id;

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  values (
    new.student_id,
    new.class_id,
    'enrollment',
    case when new.status = 'enrolled' then 'Class enrollment approved' else 'Class enrollment declined' end,
    case when new.status = 'enrolled'
      then 'Your request to join ' || coalesce(class_name, 'the class') || ' was approved.'
      else 'Your request to join ' || coalesce(class_name, 'the class') || ' was declined.'
    end,
    'enrollment:' || new.id::text || ':' || new.status
  )
  on conflict (recipient_id, event_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_student_enrollment_review() from public, anon, authenticated;

drop trigger if exists class_enrollment_review_notify_student on public.class_enrollments;
create trigger class_enrollment_review_notify_student
  after update of status on public.class_enrollments
  for each row execute function public.notify_student_enrollment_review();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'class_enrollments'
     ) then
    alter publication supabase_realtime add table public.class_enrollments;
  end if;
end;
$$;
