-- Step 75: let students receive Realtime events for their own published grades.
-- Run after steps 21, 22, and 36.
-- The table remains private: the SELECT policy exposes only the signed-in
-- student's rows while they are actively enrolled in the class.

drop policy if exists students_read_own_enrolled_published_grades
  on public.class_published_grades;

create policy students_read_own_enrolled_published_grades
  on public.class_published_grades
  for select
  to authenticated
  using (
    student_id = (select auth.uid())
    and public.is_enrolled_student(class_id)
  );

grant select on public.class_published_grades to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'class_published_grades'
     ) then
    alter publication supabase_realtime add table public.class_published_grades;
  end if;
end;
$$;
