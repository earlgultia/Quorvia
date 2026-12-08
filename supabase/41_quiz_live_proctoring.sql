-- Live, teacher-to-student quiz signaling. This stores only short-lived
-- WebRTC setup messages (SDP/ICE), never camera or microphone recordings.
create table if not exists public.quiz_proctor_signals (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('offer', 'answer', 'ice', 'event', 'end')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists quiz_proctor_signals_recipient_idx
  on public.quiz_proctor_signals(recipient_id, attempt_id, created_at);

alter table public.quiz_proctor_signals enable row level security;

drop policy if exists "Quiz participants read live proctor signals" on public.quiz_proctor_signals;
create policy "Quiz participants read live proctor signals"
on public.quiz_proctor_signals for select to authenticated
using (
  exists (
    select 1
    from public.quiz_attempts a
    join public.quizzes q on q.id = a.quiz_id
    where a.id = attempt_id
      and (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
      and ((a.student_id = (select auth.uid()) and q.author_id = recipient_id)
        or (q.author_id = (select auth.uid()) and a.student_id = recipient_id))
  )
);

drop policy if exists "Quiz participants send live proctor signals" on public.quiz_proctor_signals;
create policy "Quiz participants send live proctor signals"
on public.quiz_proctor_signals for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1
    from public.quiz_attempts a
    join public.quizzes q on q.id = a.quiz_id
    where a.id = attempt_id and a.status = 'in_progress'
      and ((a.student_id = (select auth.uid()) and q.author_id = recipient_id)
        or (q.author_id = (select auth.uid()) and a.student_id = recipient_id
          and public.is_active_teacher_of(q.class_id)))
  )
);

drop policy if exists "Quiz participants clear live proctor signals" on public.quiz_proctor_signals;
create policy "Quiz participants clear live proctor signals"
on public.quiz_proctor_signals for delete to authenticated
using (
  exists (
    select 1
    from public.quiz_attempts a
    join public.quizzes q on q.id = a.quiz_id
    where a.id = attempt_id
      and (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
      and ((a.student_id = (select auth.uid()) and q.author_id = recipient_id)
        or (q.author_id = (select auth.uid()) and a.student_id = recipient_id))
  )
);

revoke all on public.quiz_proctor_signals from anon, public;
grant select, insert, delete on public.quiz_proctor_signals to authenticated;

create or replace function public.clear_finished_quiz_proctor_signals()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'in_progress' and new.status <> 'in_progress' then
    delete from public.quiz_proctor_signals where attempt_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists quiz_attempt_clear_proctor_signals on public.quiz_attempts;
create trigger quiz_attempt_clear_proctor_signals
after update of status on public.quiz_attempts
for each row execute function public.clear_finished_quiz_proctor_signals();

revoke all on function public.clear_finished_quiz_proctor_signals() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'quiz_proctor_signals'
     ) then
    alter publication supabase_realtime add table public.quiz_proctor_signals;
  end if;
end;
$$;
