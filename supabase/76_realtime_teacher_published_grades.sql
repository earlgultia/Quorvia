-- Step 76: allow teachers to receive Realtime updates for published grades
-- in the classes they own. Run after steps 21, 22, and 36.

drop policy if exists teachers_read_own_class_published_grades
  on public.class_published_grades;

create policy teachers_read_own_class_published_grades
  on public.class_published_grades
  for select
  to authenticated
  using (public.is_active_teacher_of(class_id));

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
