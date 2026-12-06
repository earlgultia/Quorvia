-- Step 5: safe class enrollment by one-time-known class code.
create or replace function public.generate_enrollment_code()
returns text language sql volatile security definer set search_path = ''
as $$ select 'QUOR-' || upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8)) $$;
revoke all on function public.generate_enrollment_code() from public;
grant execute on function public.generate_enrollment_code() to authenticated;

alter table public.classes alter column enrollment_code set default public.generate_enrollment_code();

create or replace function public.join_class_with_code(class_code text)
returns table(joined_class_id uuid, enrollment_status text)
language plpgsql security definer set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  caller_role public.app_role;
  target public.classes%rowtype;
  existing_status text;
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
  select e.status into existing_status from public.class_enrollments e
  where e.class_id = target.id and e.student_id = caller_id;
  if found then
    return query select target.id, existing_status;
    return;
  end if;
  next_status := case when target.enrollment_requires_approval then 'pending' else 'enrolled' end;
  insert into public.class_enrollments (class_id, student_id, status, enrolled_at)
  values (target.id, caller_id, next_status, case when next_status = 'enrolled' then now() else null end);
  return query select target.id, next_status;
end;
$$;

create or replace function public.regenerate_class_enrollment_code(target_class uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare new_code text;
begin
  update public.classes c set enrollment_code = public.generate_enrollment_code()
  where c.id = target_class and (
    c.teacher_id = (select auth.uid()) or public.is_active_admin()
  ) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active);
  if not found then raise exception 'Class not found or permission denied.' using errcode = '42501'; end if;
  select c.enrollment_code into new_code from public.classes c where c.id = target_class;
  return new_code;
end;
$$;

create or replace function public.prevent_class_teacher_reassignment()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and new.teacher_id is distinct from old.teacher_id and not public.is_active_admin() then
    raise exception 'Only an active super admin can reassign a class teacher.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists classes_prevent_teacher_reassignment on public.classes;
create trigger classes_prevent_teacher_reassignment before update of teacher_id on public.classes
for each row execute function public.prevent_class_teacher_reassignment();

revoke all on function public.join_class_with_code(text) from public;
revoke all on function public.regenerate_class_enrollment_code(uuid) from public;
grant execute on function public.join_class_with_code(text) to authenticated;
grant execute on function public.regenerate_class_enrollment_code(uuid) to authenticated;


