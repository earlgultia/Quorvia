-- Step 89: refresh enrolled students' class lists when a teacher renames a subject.
-- Run after step 88. Existing subject RLS policies scope Realtime rows to accessible classes.

begin;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and to_regclass('public.subjects') is not null
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'subjects'
     ) then
    alter publication supabase_realtime add table public.subjects;
  end if;
end;
$$;

commit;
