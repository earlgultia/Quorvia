-- Step 54: publish class materials so an open Classwork tab updates as teachers
-- add or remove shared files and links.
-- Run after step 43.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'class_materials'
     ) then
    alter publication supabase_realtime add table public.class_materials;
  end if;
end;
$$;
