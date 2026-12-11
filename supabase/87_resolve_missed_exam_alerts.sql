-- Step 87: clear teacher alerts after a missed-exam request is decided or redeemed.
-- Run after steps 47 and 79.
begin;

create or replace function public.resolve_teacher_missed_exam_request_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_teacher uuid;
begin
  if old.status = new.status or new.status not in ('code_issued', 'declined', 'completed') then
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
      and n.notification_type = 'assessment'
      and n.event_key like 'exam-request:' || new.id::text || ':%'
      and n.read_at is null;
  end if;

  return new;
end;
$$;

revoke all on function public.resolve_teacher_missed_exam_request_alert() from public, anon, authenticated;

drop trigger if exists missed_exam_resolve_teacher_alert on public.missed_exam_requests;
create trigger missed_exam_resolve_teacher_alert
  after update of status on public.missed_exam_requests
  for each row execute function public.resolve_teacher_missed_exam_request_alert();

commit;
