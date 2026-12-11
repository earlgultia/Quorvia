-- Step 84: remove transient WebRTC signaling data when a quiz attempt closes.
-- Apply after steps 41 and 79.

create or replace function public.clear_quiz_proctor_signals_when_attempt_closes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'in_progress' and new.status <> 'in_progress' then
    delete from public.quiz_proctor_signals
    where attempt_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.clear_quiz_proctor_signals_when_attempt_closes() from public, anon, authenticated;

drop trigger if exists quiz_attempts_clear_closed_proctor_signals on public.quiz_attempts;
create trigger quiz_attempts_clear_closed_proctor_signals
  after update of status on public.quiz_attempts
  for each row
  when (old.status = 'in_progress' and new.status <> 'in_progress')
  execute function public.clear_quiz_proctor_signals_when_attempt_closes();

-- Clean up signaling left behind by attempts that closed before this step.
delete from public.quiz_proctor_signals s
where exists (
  select 1 from public.quiz_attempts a
  where a.id = s.attempt_id and a.status <> 'in_progress'
);
