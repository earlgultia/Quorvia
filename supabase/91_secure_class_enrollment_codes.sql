-- Step 91: protect class invitation codes from student reads.
-- Apply after the existing class, role, and RLS setup.

begin;

revoke select on table public.classes from public, anon, authenticated;
revoke select (enrollment_code) on table public.classes from public, anon, authenticated;
grant select (
  id,
  teacher_id,
  subject_id,
  academic_year_id,
  semester_id,
  name,
  section,
  room,
  grade_level,
  description,
  enrollment_requires_approval,
  is_active,
  archived_at,
  created_at,
  updated_at
) on table public.classes to authenticated;

create or replace function public.get_my_class_enrollment_codes(target_class_ids uuid[] default null)
returns table(class_id uuid, enrollment_code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null or not exists (
    select 1
    from public.profiles p
    where p.id = caller
      and p.is_active
      and p.role in ('teacher'::public.app_role, 'super_admin'::public.app_role)
  ) then
    raise exception 'An active teacher or Super Admin account is required.' using errcode = '42501';
  end if;

  return query
  select c.id, c.enrollment_code
  from public.classes c
  where (target_class_ids is null or c.id = any(target_class_ids))
    and (
      (c.teacher_id = caller and exists (
        select 1 from public.profiles p
        where p.id = caller and p.role = 'teacher'::public.app_role and p.is_active
      ))
      or exists (
        select 1 from public.profiles p
        where p.id = caller and p.role = 'super_admin'::public.app_role and p.is_active
      )
    )
  order by c.created_at desc;
end;
$$;

revoke all on function public.get_my_class_enrollment_codes(uuid[]) from public, anon;
grant execute on function public.get_my_class_enrollment_codes(uuid[]) to authenticated;

commit;
