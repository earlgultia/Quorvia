-- Step 70: let assigned teachers receive realtime check-in rows for their classes.
-- Run after step 19. RLS limits check-in rows to the assigned teacher; session lookup exposes only IDs.

grant select on public.attendance_records to authenticated;
grant select (id, class_id) on public.attendance_sessions to authenticated;

drop policy if exists "Assigned teachers resolve class attendance sessions" on public.attendance_sessions;
create policy "Assigned teachers resolve class attendance sessions"
  on public.attendance_sessions
  for select to authenticated
  using (public.is_active_teacher_of(class_id));

drop policy if exists "Assigned teachers read class attendance records" on public.attendance_records;
create policy "Assigned teachers read class attendance records"
  on public.attendance_records
  for select to authenticated
  using (
    exists (
      select 1 from public.attendance_sessions s
      where s.id = attendance_records.session_id
        and public.is_active_teacher_of(s.class_id)
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'attendance_records'
     ) then
    alter publication supabase_realtime add table public.attendance_records;
  end if;
end;
$$;
