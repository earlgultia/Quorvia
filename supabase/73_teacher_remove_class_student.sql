-- Step 73: allow the assigned teacher to remove an enrolled student from their class.
-- Run after steps 6, 26, and 37.

create or replace function public.teacher_remove_class_student(target_enrollment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  enrollment public.class_enrollments%rowtype;
  class_name text;
  event_time timestamptz := clock_timestamp();
begin
  select * into enrollment
  from public.class_enrollments
  where id = target_enrollment
  for update;

  if not found then
    raise exception 'Enrollment record not found.' using errcode = '22023';
  end if;
  if not public.is_active_teacher_of(enrollment.class_id) then
    raise exception 'Only the assigned teacher can remove a student from this class.' using errcode = '42501';
  end if;
  if enrollment.status <> 'enrolled' then
    raise exception 'Only an enrolled student can be removed.' using errcode = '23514';
  end if;

  select c.name into class_name from public.classes c where c.id = enrollment.class_id;

  update public.class_enrollments
  set status = 'removed', enrolled_at = null
  where id = target_enrollment;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'student_removed_from_class', 'class_enrollment', target_enrollment,
    jsonb_build_object('class_id', enrollment.class_id, 'student_id', enrollment.student_id));

  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  values (enrollment.student_id, enrollment.class_id, 'enrollment', 'Removed from class',
    'Your enrollment in ' || coalesce(class_name, 'a class') || ' was removed by your teacher.',
    'enrollment:' || target_enrollment::text || ':removed:' || event_time::text)
  on conflict (recipient_id, event_key) do nothing;
end;
$$;

revoke all on function public.teacher_remove_class_student(uuid) from public, anon;
grant execute on function public.teacher_remove_class_student(uuid) to authenticated;
