-- Step 86: clear the teacher's new-request alert once the pending request is resolved.
-- Run after steps 47 and 50.
begin;

create or replace function public.resolve_teacher_enrollment_request_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_teacher uuid;
begin
  if old.status <> 'pending' or new.status not in ('enrolled', 'rejected', 'removed') then
    return new;
  end if;

  select c.teacher_id into assigned_teacher
  from public.classes c
  where c.id = new.class_id;

  if assigned_teacher is not null then
    update public.user_notifications n
    set read_at = coalesce(n.read_at, now())
    where n.recipient_id = assigned_teacher
      and n.class_id = new.class_id
      and n.notification_type = 'enrollment'
      and n.event_key like 'enrollment-request:' || new.id::text || ':%'
      and n.read_at is null;
  end if;

  return new;
end;
$$;

revoke all on function public.resolve_teacher_enrollment_request_alert() from public, anon, authenticated;

drop trigger if exists class_enrollment_resolve_teacher_alert on public.class_enrollments;
create trigger class_enrollment_resolve_teacher_alert
  after update of status on public.class_enrollments
  for each row execute function public.resolve_teacher_enrollment_request_alert();

commit;
