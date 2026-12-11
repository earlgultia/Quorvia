-- Step 80: deliver notifications for class announcements scheduled for a future time.
-- Apply after steps 8 and 26. The student notification feed calls this catch-up RPC.
begin;

create or replace function public.sync_due_class_post_notifications()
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
  select caller, p.class_id, 'announcement', left(p.title, 180),
    'New class announcement', 'post:' || p.id::text
  from public.class_posts p
  join public.classes c on c.id = p.class_id and c.is_active
  join public.class_enrollments e on e.class_id = p.class_id
    and e.student_id = caller and e.status = 'enrolled'
    and e.enrolled_at <= p.published_at
  where p.published_at <= now()
  on conflict (recipient_id, event_key) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke all on function public.sync_due_class_post_notifications() from public, anon;
grant execute on function public.sync_due_class_post_notifications() to authenticated;

commit;
