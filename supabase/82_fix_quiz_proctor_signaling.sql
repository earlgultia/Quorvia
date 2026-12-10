-- Step 82: allow each quiz-proctor participant to read and clear messages
-- exchanged with the other participant. The original policy matched the
-- other user's ID against recipient_id only, which blocked one direction.

drop policy if exists "Quiz participants read live proctor signals" on public.quiz_proctor_signals;
create policy "Quiz participants read live proctor signals"
on public.quiz_proctor_signals for select to authenticated
using (
  (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
  and exists (
    select 1
    from public.quiz_attempts a
    join public.quizzes q on q.id = a.quiz_id
    where a.id = quiz_proctor_signals.attempt_id
      and a.status = 'in_progress'
      and (
        (a.student_id = (select auth.uid()) and q.author_id in (quiz_proctor_signals.sender_id, quiz_proctor_signals.recipient_id))
        or (q.author_id = (select auth.uid()) and a.student_id in (quiz_proctor_signals.sender_id, quiz_proctor_signals.recipient_id))
      )
  )
);

drop policy if exists "Quiz participants clear live proctor signals" on public.quiz_proctor_signals;
create policy "Quiz participants clear live proctor signals"
on public.quiz_proctor_signals for delete to authenticated
using (
  (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
  and exists (
    select 1
    from public.quiz_attempts a
    join public.quizzes q on q.id = a.quiz_id
    where a.id = quiz_proctor_signals.attempt_id
      and (
        (a.student_id = (select auth.uid()) and q.author_id in (quiz_proctor_signals.sender_id, quiz_proctor_signals.recipient_id))
        or (q.author_id = (select auth.uid()) and a.student_id in (quiz_proctor_signals.sender_id, quiz_proctor_signals.recipient_id))
      )
  )
);
