-- Step 83: after a teacher unlocks a three-flag attempt, the next new flag
-- locks it immediately. The cumulative flag count is intentionally preserved.

create or replace function public.record_quiz_proctor_flag(target_attempt uuid, target_code text, target_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.quiz_attempts%rowtype;
  q public.quizzes%rowtype;
  teacher_id uuid;
  safe_message text;
  total_flags integer;
  was_locked boolean := false;
begin
  if target_code not in ('face_missing','multiple_faces','gaze_estimate','face_direction','tab_hidden') then
    raise exception 'Unsupported proctor flag.' using errcode = '22023';
  end if;

  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> (select auth.uid()) or a.status <> 'in_progress' then
    raise exception 'This assessment attempt is unavailable.' using errcode = '42501';
  end if;
  if a.proctor_locked_at is not null then
    return jsonb_build_object('flag_count', a.proctor_flag_count, 'locked', true, 'duplicate', true);
  end if;
  if a.ends_at <= now() then
    raise exception 'This assessment attempt has ended.' using errcode = '23514';
  end if;

  select * into q from public.quizzes where id = a.quiz_id;
  select c.teacher_id into teacher_id from public.classes c where c.id = q.class_id;
  if not exists (select 1 from public.profiles p where p.id = a.student_id and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then
    raise exception 'You are no longer enrolled in this class.' using errcode = '42501';
  end if;

  -- Keep the normal duplicate-event debounce before the first lock. Once the
  -- teacher unlocks an attempt at 3+ flags, never debounce its next new flag.
  if a.proctor_flag_count < 3 and exists (
    select 1 from public.quiz_proctor_flags f
    where f.attempt_id = a.id and f.flag_code = target_code
      and f.created_at > now() - interval '20 seconds'
  ) then
    return jsonb_build_object('flag_count', a.proctor_flag_count, 'locked', false, 'duplicate', true);
  end if;

  safe_message := left(coalesce(nullif(trim(target_message), ''), target_code), 400);
  insert into public.quiz_proctor_flags(attempt_id, student_id, flag_code, message)
  values (a.id, a.student_id, target_code, safe_message);
  total_flags := a.proctor_flag_count + 1;

  if total_flags >= 3 then
    update public.quiz_attempts
    set proctor_flag_count = total_flags,
        proctor_locked_at = now(),
        proctor_remaining_seconds = greatest(0, ceil(extract(epoch from (ends_at - now())))::integer),
        ends_at = 'infinity'::timestamptz
    where id = a.id;
    was_locked := true;
    insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
    values (teacher_id, q.class_id, 'assessment', 'Student locked out of an assessment',
      'A student reached the proctor flag limit. Review the attempt and issue a one-time continuation code if appropriate.',
      'assessment-lock:' || a.id::text || ':' || total_flags::text)
    on conflict (recipient_id, event_key) do nothing;
  else
    update public.quiz_attempts set proctor_flag_count = total_flags where id = a.id;
  end if;

  return jsonb_build_object('flag_count', total_flags, 'locked', was_locked, 'duplicate', false);
end;
$$;

revoke all on function public.record_quiz_proctor_flag(uuid,text,text) from public, anon;
grant execute on function public.record_quiz_proctor_flag(uuid,text,text) to authenticated;
