-- Step 7: audited class detail and teacher assignment management.
create or replace function public.admin_update_class(
  target_class uuid, next_name text, next_teacher uuid, next_subject uuid,
  next_year uuid, next_semester uuid, next_section text, next_room text,
  next_grade_level text, next_description text, next_approval boolean
)
returns void language plpgsql security definer set search_path = ''
as $$
declare old_class public.classes%rowtype; teacher_role public.app_role; teacher_active boolean;
begin
  if not public.is_active_admin() then raise exception 'Super admin access required.' using errcode = '42501'; end if;
  select * into old_class from public.classes where id = target_class for update;
  if not found then raise exception 'Class not found.' using errcode = '22023'; end if;
  select role, is_active into teacher_role, teacher_active from public.profiles where id = next_teacher;
  if teacher_role is distinct from 'teacher'::public.app_role or not coalesce(teacher_active, false) then
    raise exception 'Choose an active teacher account.' using errcode = '23514';
  end if;
  if length(trim(next_name)) < 2 then raise exception 'Class name must contain at least 2 characters.' using errcode = '23514'; end if;
  update public.classes set
    name = trim(next_name), teacher_id = next_teacher, subject_id = next_subject,
    academic_year_id = next_year, semester_id = next_semester,
    section = nullif(trim(next_section), ''), room = nullif(trim(next_room), ''),
    grade_level = nullif(trim(next_grade_level), ''), description = nullif(trim(next_description), ''),
    enrollment_requires_approval = next_approval
  where id = target_class;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'class_details_updated', 'class', target_class,
    jsonb_build_object('old_name', old_class.name, 'new_name', trim(next_name),
      'old_teacher_id', old_class.teacher_id, 'new_teacher_id', next_teacher,
      'old_subject_id', old_class.subject_id, 'new_subject_id', next_subject,
      'old_year_id', old_class.academic_year_id, 'new_year_id', next_year,
      'old_semester_id', old_class.semester_id, 'new_semester_id', next_semester));
end;
$$;
revoke all on function public.admin_update_class(uuid, text, uuid, uuid, uuid, uuid, text, text, text, text, boolean) from public;
grant execute on function public.admin_update_class(uuid, text, uuid, uuid, uuid, uuid, text, text, text, text, boolean) to authenticated;
