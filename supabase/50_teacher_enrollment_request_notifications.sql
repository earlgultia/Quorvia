-- Step 50: alert the assigned teacher when a student requests class enrollment.
-- Run after steps 37 and 47.

create or replace function public.notify_teacher_of_enrollment_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  class_name text;
  teacher uuid;
  student_name text;
begin
  if new.status <> 'pending' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'pending' then
      return new;
    end if;
  end if;

  select c.name, c.teacher_id into class_name, teacher
  from public.classes c
  where c.id = new.class_id;
  if not found then
    return new;
  end if;

  select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'A student')
    into student_name
  from public.profiles p
  where p.id = new.student_id and p.is_active;
  if student_name is null then
    return new;
  end if;

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  select teacher, new.class_id, 'enrollment', 'New class enrollment request',
    left(student_name || ' requested to join ' || class_name || '.', 500),
    'enrollment-request:' || new.id::text || ':' || extract(epoch from new.requested_at)::text
  where exists (
    select 1 from public.profiles p
    where p.id = teacher and p.role = 'teacher'::public.app_role and p.is_active
  )
  on conflict (recipient_id, event_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_teacher_of_enrollment_request() from public, anon, authenticated;

drop trigger if exists class_enrollment_request_notify_teacher on public.class_enrollments;
create trigger class_enrollment_request_notify_teacher
  after insert or update of status on public.class_enrollments
  for each row execute function public.notify_teacher_of_enrollment_request();
