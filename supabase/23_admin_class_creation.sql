-- Step 23: audited super-admin class creation with teacher assignment.
-- Run after step 7 and the other numbered setup scripts.

create or replace function public.admin_create_class(
  target_teacher uuid,
  class_name text,
  next_subject uuid default null,
  next_year uuid default null,
  next_semester uuid default null,
  next_section text default null,
  next_room text default null,
  next_grade_level text default null,
  next_description text default null,
  next_approval boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  teacher_role public.app_role;
  teacher_active boolean;
  new_class_id uuid;
begin
  if not public.is_active_admin() then
    raise exception 'Super admin access required.' using errcode = '42501';
  end if;
  if length(trim(coalesce(class_name, ''))) < 2 then
    raise exception 'Class name must contain at least 2 characters.' using errcode = '23514';
  end if;

  select p.role, p.is_active into teacher_role, teacher_active
  from public.profiles p where p.id = target_teacher;
  if teacher_role is distinct from 'teacher'::public.app_role or not coalesce(teacher_active, false) then
    raise exception 'Choose an active teacher account.' using errcode = '23514';
  end if;

  insert into public.classes(
    teacher_id, name, subject_id, academic_year_id, semester_id,
    section, room, grade_level, description, enrollment_requires_approval
  ) values (
    target_teacher, trim(class_name), next_subject, next_year, next_semester,
    nullif(trim(coalesce(next_section, '')), ''), nullif(trim(coalesce(next_room, '')), ''),
    nullif(trim(coalesce(next_grade_level, '')), ''), nullif(trim(coalesce(next_description, '')), ''),
    coalesce(next_approval, true)
  ) returning id into new_class_id;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'class_created', 'class', new_class_id,
    jsonb_build_object('name', trim(class_name), 'teacher_id', target_teacher,
      'subject_id', next_subject, 'academic_year_id', next_year, 'semester_id', next_semester));

  return new_class_id;
end;
$$;

revoke all on function public.admin_create_class(uuid, text, uuid, uuid, uuid, text, text, text, text, boolean) from public;
grant execute on function public.admin_create_class(uuid, text, uuid, uuid, uuid, text, text, text, text, boolean) to authenticated;
