-- Step 38: let a student leave a class while preserving enrollment and attendance history.

create or replace function public.leave_class_enrollment(target_class uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := (select auth.uid()); enrollment public.class_enrollments%rowtype;
begin
  if caller is null or not exists (
    select 1 from public.profiles p where p.id = caller and p.role = 'student'::public.app_role and p.is_active
  ) then
    raise exception 'Only an active student can leave a class.' using errcode = '42501';
  end if;

  select * into enrollment from public.class_enrollments e
  where e.class_id = target_class and e.student_id = caller for update;
  if not found or enrollment.status not in ('enrolled', 'pending') then
    raise exception 'You do not have an active enrollment request for this class.' using errcode = '22023';
  end if;

  update public.class_enrollments set status = 'removed' where id = enrollment.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (caller, 'student_left_class', 'class_enrollment', enrollment.id,
    jsonb_build_object('class_id', target_class, 'student_id', caller, 'previous_status', enrollment.status));
end;
$$;

create or replace function public.join_class_with_code(class_code text)
returns table(joined_class_id uuid, enrollment_status text)
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := (select auth.uid());
  caller_role public.app_role;
  target public.classes%rowtype;
  existing public.class_enrollments%rowtype;
  next_status text;
begin
  if caller_id is null then raise exception 'Sign in to join a class.' using errcode = '28000'; end if;
  select p.role into caller_role from public.profiles p where p.id = caller_id and p.is_active;
  if caller_role is distinct from 'student'::public.app_role then
    raise exception 'Only active student accounts can join classes.' using errcode = '42501';
  end if;
  select c.* into target from public.classes c
  where upper(c.enrollment_code) = upper(trim(class_code)) and c.is_active and c.archived_at is null;
  if not found then raise exception 'That class code is invalid or inactive.' using errcode = '22023'; end if;

  select e.* into existing from public.class_enrollments e
  where e.class_id = target.id and e.student_id = caller_id for update;
  next_status := case when target.enrollment_requires_approval then 'pending' else 'enrolled' end;
  if found then
    if existing.status = 'removed' then
      update public.class_enrollments set status = next_status, requested_at = now(),
        enrolled_at = case when next_status = 'enrolled' then now() else null end
      where id = existing.id;
      return query select target.id, next_status;
      return;
    end if;
    return query select target.id, existing.status;
    return;
  end if;

  insert into public.class_enrollments (class_id, student_id, status, enrolled_at)
  values (target.id, caller_id, next_status, case when next_status = 'enrolled' then now() else null end);
  return query select target.id, next_status;
end;
$$;

revoke all on function public.leave_class_enrollment(uuid) from public, anon;
grant execute on function public.leave_class_enrollment(uuid) to authenticated;
revoke all on function public.join_class_with_code(text) from public, anon;
grant execute on function public.join_class_with_code(text) to authenticated;
