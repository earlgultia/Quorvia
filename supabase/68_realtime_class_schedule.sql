-- Step 68: refresh open calendars when assignments or quizzes change.
-- Run after steps 43 and 47. Row-level security continues to scope each user's events.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'assignments'
    ) then
      alter publication supabase_realtime add table public.assignments;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'quizzes'
    ) then
      alter publication supabase_realtime add table public.quizzes;
    end if;
  end if;
end;
$$;
