-- Step 72: publish minimal attendance session metadata so open class tabs refresh immediately.
-- Run after steps 19, 37, and 70. The secret and session details remain available through RPCs only.

grant select (id, class_id) on public.attendance_sessions to authenticated;

drop policy if exists "Assigned teachers resolve class attendance sessions" on public.attendance_sessions;
drop policy if exists "Class members resolve attendance sessions" on public.attendance_sessions;
create policy "Class members resolve attendance sessions"
  on public.attendance_sessions
  for select to authenticated
  using (
    public.is_active_admin()
    or public.is_active_teacher_of(class_id)
    or public.is_enrolled_student(class_id)
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'attendance_sessions'
     ) then
    alter publication supabase_realtime add table public.attendance_sessions;
  end if;
end;
$$;
