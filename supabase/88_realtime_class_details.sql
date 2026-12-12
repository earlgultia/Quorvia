-- Step 88: refresh enrolled students' class lists immediately when a teacher edits class details.
-- Run after step 47. Existing class RLS policies continue to limit visible rows.

begin;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and to_regclass('public.classes') is not null
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'classes'
     ) then
    alter publication supabase_realtime add table public.classes;
  end if;
end;
$$;

commit;
