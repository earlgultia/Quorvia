-- Step 78: secure class-scoped live video rooms and student start notifications.
-- Apply after steps 2, 3, 4, 26, and 47.

create table if not exists public.class_live_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  room_name text not null unique,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create unique index if not exists one_active_live_session_per_class
  on public.class_live_sessions(class_id) where ended_at is null;
create index if not exists class_live_sessions_class_started_idx
  on public.class_live_sessions(class_id, started_at desc);

alter table public.class_live_sessions enable row level security;
drop policy if exists "Class members can view live session state" on public.class_live_sessions;
create policy "Class members can view live session state"
  on public.class_live_sessions for select to authenticated
  using (public.is_active_teacher_of(class_id) or public.is_enrolled_student(class_id));
revoke all on public.class_live_sessions from anon, public, authenticated;
-- Realtime requires table-level SELECT; RLS limits visible rows to this class's teacher and enrolled students.
-- room_name is an opaque identifier, not an access credential. The Edge Function never returns it to clients.
grant select on public.class_live_sessions to authenticated;

create or replace function public.notify_live_class_started()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
  select e.student_id, new.class_id, 'announcement', 'Your class is live',
    'Your teacher started a live class. Tap to join now.', 'live-class:' || new.id::text
  from public.class_enrollments e
  join public.profiles p on p.id = e.student_id and p.role = 'student' and p.is_active
  where e.class_id = new.class_id and e.status = 'enrolled'
  on conflict (recipient_id, event_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_live_class_started() from public, anon, authenticated;
drop trigger if exists class_live_started_notify_students on public.class_live_sessions;
create trigger class_live_started_notify_students after insert on public.class_live_sessions
  for each row execute function public.notify_live_class_started();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'class_live_sessions') then
    alter publication supabase_realtime add table public.class_live_sessions;
  end if;
end $$;
