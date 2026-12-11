-- Step 65: deliver assignment alerts when a scheduled assignment becomes available.
-- Run after steps 11 and 26. The app calls this when a student notification feed loads.

create or replace function public.sync_due_assignment_notifications()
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
  select caller, a.class_id, 'assignment', a.title,
    'A new assignment is available', 'assignment:' || a.id::text
  from public.assignments a
  where a.published_at is not null and a.published_at <= now()
    and a.assigned_at <= now() and a.archived_at is null
    and (a.due_at >= now() or a.late_policy <> 'reject_late')
    and exists (
      select 1 from public.class_enrollments e
      where e.class_id = a.class_id and e.student_id = caller and e.status = 'enrolled'
        and e.enrolled_at <= greatest(a.assigned_at, a.published_at)
    )
  on conflict (recipient_id, event_key) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke all on function public.sync_due_assignment_notifications() from public, anon;
grant execute on function public.sync_due_assignment_notifications() to authenticated;
