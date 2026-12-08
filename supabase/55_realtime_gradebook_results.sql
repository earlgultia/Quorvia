-- Step 55: publish assessment and assignment result changes so an open teacher
-- Gradebook can refresh its draft calculations as work is graded.
-- Run after step 43.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'assignment_submissions'
    ) then
      alter publication supabase_realtime add table public.assignment_submissions;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'quiz_attempts'
    ) then
      alter publication supabase_realtime add table public.quiz_attempts;
    end if;
  end if;
end;
$$;
