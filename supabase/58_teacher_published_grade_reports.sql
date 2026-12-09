-- Step 58: let assigned teachers export and review published grade snapshots.
-- Run after step 22.

create or replace function public.get_teacher_published_grade_report(target_class uuid)
returns table (
  student_id uuid,
  student_number text,
  first_name text,
  middle_name text,
  last_name text,
  published_percentage numeric,
  published_grade_label text,
  is_passing boolean,
  student_published_at timestamptz
)
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_active_teacher_of(target_class) then
    raise exception 'Only the assigned active teacher can view this grade report.' using errcode = '42501';
  end if;

  return query
  select g.student_id, p.student_number, p.first_name, p.middle_name, p.last_name,
    g.overall_percentage, g.grade_label, g.is_passing, g.published_at
  from public.class_published_grades g
  join public.profiles p on p.id = g.student_id
  where g.class_id = target_class
    and g.grade_scope = '00000000-0000-0000-0000-000000000000'::uuid
  order by p.last_name, p.first_name, p.student_number;
end;
$$;

revoke all on function public.get_teacher_published_grade_report(uuid) from public;
grant execute on function public.get_teacher_published_grade_report(uuid) to authenticated;
