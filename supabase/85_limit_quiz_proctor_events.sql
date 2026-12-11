-- The app now sends exam proctor events through Supabase and media through
-- LiveKit. Remove any legacy SDP/ICE messages and reject them going forward.
-- Run after steps 41 and 84.
begin;

delete from public.quiz_proctor_signals
where kind not in ('event', 'end');

-- Signaling rows are short-lived metadata, never media or SDP. Remove any
-- oversized legacy payload before enforcing the storage bound.
delete from public.quiz_proctor_signals
where jsonb_typeof(payload) is distinct from 'object'
   or octet_length(payload::text) > 2048;

alter table public.quiz_proctor_signals
  drop constraint if exists quiz_proctor_signals_kind_check;

alter table public.quiz_proctor_signals
  add constraint quiz_proctor_signals_kind_check
  check (kind in ('event', 'end'));

alter table public.quiz_proctor_signals
  drop constraint if exists quiz_proctor_signals_payload_size_check;

alter table public.quiz_proctor_signals
  add constraint quiz_proctor_signals_payload_size_check
  check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 2048);

comment on table public.quiz_proctor_signals is
  'Short-lived quiz proctor warning and live-view lifecycle events; assessment media uses LiveKit.';

commit;
