-- Step 79: persistent proctor flags, teacher-issued attempt recovery codes,
-- and teacher approval codes for students who missed an exam.
-- Apply after steps 6, 12, 13, 18, 26, 34, 37, 41, and 43.

alter table public.quiz_attempts
  add column if not exists proctor_flag_count integer not null default 0 check (proctor_flag_count >= 0),
  add column if not exists proctor_locked_at timestamptz,
  add column if not exists proctor_remaining_seconds integer check (proctor_remaining_seconds is null or proctor_remaining_seconds >= 0);

create table if not exists public.quiz_proctor_flags (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  flag_code text not null check (flag_code in ('face_missing','multiple_faces','gaze_estimate','face_direction','tab_hidden')),
  message text not null check (length(message) between 1 and 400),
  created_at timestamptz not null default now()
);
create index if not exists quiz_proctor_flags_attempt_idx on public.quiz_proctor_flags(attempt_id, created_at desc);
alter table public.quiz_proctor_flags enable row level security;
drop policy if exists "Students and class teachers read proctor flags" on public.quiz_proctor_flags;
create policy "Students and class teachers read proctor flags" on public.quiz_proctor_flags
  for select to authenticated using (
    student_id = (select auth.uid()) or exists (
      select 1 from public.quiz_attempts a join public.quizzes q on q.id = a.quiz_id
      where a.id = attempt_id and public.is_active_teacher_of(q.class_id)
    )
  );
revoke all on public.quiz_proctor_flags from anon, public, authenticated;
grant select on public.quiz_proctor_flags to authenticated;

create table if not exists public.missed_exam_requests (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (length(reason) between 5 and 1000),
  status text not null default 'pending' check (status in ('pending','code_issued','declined','completed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (quiz_id, student_id)
);
create index if not exists missed_exam_requests_teacher_idx on public.missed_exam_requests(class_id, status, created_at desc);
alter table public.missed_exam_requests enable row level security;
drop policy if exists "Student and assigned teacher read missed exam requests" on public.missed_exam_requests;
create policy "Student and assigned teacher read missed exam requests" on public.missed_exam_requests
  for select to authenticated using (student_id = (select auth.uid()) or public.is_active_teacher_of(class_id));
revoke all on public.missed_exam_requests from anon, public, authenticated;
grant select on public.missed_exam_requests to authenticated;

create or replace function public.notify_teacher_of_missed_exam_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare teacher_id uuid; exam_title text;
begin
  if tg_op = 'UPDATE' and not (old.status = 'declined' and new.status = 'pending') then return new; end if;
  select c.teacher_id, q.title into teacher_id, exam_title
  from public.quizzes q join public.classes c on c.id = q.class_id
  where q.id = new.quiz_id;
  insert into public.user_notifications(recipient_id,class_id,notification_type,title,message,event_key)
    values (teacher_id,new.class_id,'assessment','Missed-exam request',
      'A student requested permission to take ' || coalesce(exam_title,'an exam') || '. Review it in the class quiz and exam list.',
      'exam-request:' || new.id::text || ':' || extract(epoch from new.created_at)::bigint::text)
    on conflict (recipient_id,event_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_teacher_of_missed_exam_request() from public, anon, authenticated;
drop trigger if exists missed_exam_request_notify_teacher on public.missed_exam_requests;
create trigger missed_exam_request_notify_teacher after insert or update of status on public.missed_exam_requests
  for each row execute function public.notify_teacher_of_missed_exam_request();

create table if not exists public.quiz_access_codes (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  issued_by uuid not null references public.profiles(id) on delete cascade,
  purpose text not null check (purpose in ('resume_locked_attempt','missed_exam')),
  attempt_id uuid references public.quiz_attempts(id) on delete cascade,
  request_id uuid references public.missed_exam_requests(id) on delete cascade,
  code_hash bytea not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((purpose = 'resume_locked_attempt' and attempt_id is not null and request_id is null)
      or (purpose = 'missed_exam' and attempt_id is null and request_id is not null))
);
alter table public.quiz_access_codes enable row level security;
revoke all on public.quiz_access_codes from anon, public, authenticated;

create or replace function public.block_locked_quiz_attempt_close()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.proctor_locked_at is not null and new.proctor_locked_at is not null and new.status <> old.status then
    raise exception 'This attempt is locked pending teacher review.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.block_locked_quiz_attempt_close() from public, anon, authenticated;
drop trigger if exists quiz_attempt_cannot_close_while_proctor_locked on public.quiz_attempts;
create trigger quiz_attempt_cannot_close_while_proctor_locked before update of status on public.quiz_attempts
  for each row execute function public.block_locked_quiz_attempt_close();

create or replace function public.block_locked_quiz_answer_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare locked_at timestamptz; target_attempt uuid;
begin
  target_attempt := coalesce(new.attempt_id, old.attempt_id);
  select a.proctor_locked_at into locked_at from public.quiz_attempts a where a.id = target_attempt;
  if locked_at is not null then raise exception 'This attempt is locked. Enter the code from your teacher to continue.' using errcode = '23514'; end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function public.block_locked_quiz_answer_change() from public, anon, authenticated;
drop trigger if exists quiz_attempt_answers_block_proctor_lock on public.quiz_attempt_answers;
create trigger quiz_attempt_answers_block_proctor_lock before insert or update or delete on public.quiz_attempt_answers
  for each row execute function public.block_locked_quiz_answer_change();

create or replace function public.get_quiz_attempt_questions(target_attempt uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.quiz_attempts%rowtype; q public.quizzes%rowtype; result jsonb; caller uuid := (select auth.uid());
begin
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> caller or a.status <> 'in_progress' then raise exception 'Quiz attempt is unavailable.' using errcode = '42501'; end if;
  if a.proctor_locked_at is not null then raise exception 'This attempt is locked. Enter the code from your teacher to continue.' using errcode = '23514'; end if;
  if a.ends_at <= now() then raise exception 'This attempt has expired. Reload the class to finalize saved answers.' using errcode = '23514'; end if;
  select * into q from public.quizzes where id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active)
    or not public.is_enrolled_student(q.class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  select jsonb_agg(jsonb_build_object('question_id', b.id, 'question_type', qq.question_type, 'prompt', b.prompt,
    'options', b.options, 'points', qq.points, 'position', qq.position,
    'selected_index', aa.selected_index, 'selected_indices', aa.selected_indices, 'response_text', aa.response_text)
    order by case when q.shuffle_questions then md5(a.id::text || b.id::text) end,
      case when not q.shuffle_questions then qq.position end)
  into result from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id
  left join public.quiz_attempt_answers aa on aa.attempt_id = a.id and aa.question_id = b.id
  where qq.quiz_id = a.quiz_id;
  return coalesce(result, '[]'::jsonb);
end;
$$;
revoke all on function public.get_quiz_attempt_questions(uuid) from public, anon;
grant execute on function public.get_quiz_attempt_questions(uuid) to authenticated;

create or replace function public.record_quiz_proctor_flag(target_attempt uuid, target_code text, target_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.quiz_attempts%rowtype; q public.quizzes%rowtype; teacher_id uuid; safe_message text; total_flags integer; was_locked boolean := false;
begin
  if target_code not in ('face_missing','multiple_faces','gaze_estimate','face_direction','tab_hidden') then
    raise exception 'Unsupported proctor flag.' using errcode = '22023';
  end if;
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> (select auth.uid()) or a.status <> 'in_progress' then raise exception 'This assessment attempt is unavailable.' using errcode = '42501'; end if;
  if a.proctor_locked_at is not null then return jsonb_build_object('flag_count', a.proctor_flag_count, 'locked', true, 'duplicate', true); end if;
  if a.ends_at <= now() then raise exception 'This assessment attempt has ended.' using errcode = '23514'; end if;
  select * into q from public.quizzes where id = a.quiz_id;
  select c.teacher_id into teacher_id from public.classes c where c.id = q.class_id;
  if not exists (select 1 from public.profiles p where p.id = a.student_id and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  if exists (select 1 from public.quiz_proctor_flags f where f.attempt_id = a.id and f.flag_code = target_code and f.created_at > now() - interval '20 seconds') then
    return jsonb_build_object('flag_count', a.proctor_flag_count, 'locked', false, 'duplicate', true);
  end if;
  safe_message := left(coalesce(nullif(trim(target_message), ''), target_code), 400);
  insert into public.quiz_proctor_flags(attempt_id, student_id, flag_code, message) values (a.id, a.student_id, target_code, safe_message);
  total_flags := a.proctor_flag_count + 1;
  if total_flags >= 3 then
    update public.quiz_attempts set proctor_flag_count = total_flags,
      proctor_locked_at = now(), proctor_remaining_seconds = greatest(0, ceil(extract(epoch from (ends_at - now())))::integer),
      ends_at = 'infinity'::timestamptz where id = a.id;
    was_locked := true;
    insert into public.user_notifications(recipient_id, class_id, notification_type, title, message, event_key)
    values (teacher_id, q.class_id, 'assessment', 'Student locked out of an assessment',
      'A student reached three proctor flags. Review the attempt and issue a one-time code if appropriate.',
      'assessment-lock:' || a.id::text)
    on conflict (recipient_id, event_key) do nothing;
  else
    update public.quiz_attempts set proctor_flag_count = total_flags where id = a.id;
  end if;
  return jsonb_build_object('flag_count', total_flags, 'locked', was_locked, 'duplicate', false);
end;
$$;
revoke all on function public.record_quiz_proctor_flag(uuid,text,text) from public, anon;
grant execute on function public.record_quiz_proctor_flag(uuid,text,text) to authenticated;

create or replace function public.request_missed_exam(target_quiz uuid, request_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare q public.quizzes%rowtype; caller uuid := (select auth.uid()); request_id uuid; reason_value text := trim(coalesce(request_reason,''));
begin
  select * into q from public.quizzes where id = target_quiz;
  if not found or q.activity_type <> 'exam' or q.published_at is null or q.closes_at > now() then
    raise exception 'Only a closed, published exam can be requested.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active)
    or not public.is_enrolled_student(q.class_id) then raise exception 'Only an enrolled student can request this exam.' using errcode = '42501'; end if;
  if length(reason_value) < 5 or length(reason_value) > 1000 then raise exception 'Explain briefly why you missed the exam (5 to 1,000 characters).' using errcode = '22023'; end if;
  if exists (select 1 from public.quiz_attempts a where a.quiz_id = q.id and a.student_id = caller) then
    raise exception 'This exam already has an attempt for your account. Ask your teacher for help with that attempt.' using errcode = '23514';
  end if;
  insert into public.missed_exam_requests(quiz_id,class_id,student_id,reason)
    values (q.id,q.class_id,caller,reason_value)
  on conflict (quiz_id,student_id) do update set reason = excluded.reason, status = 'pending', reviewed_by = null, reviewed_at = null, created_at = now()
    where public.missed_exam_requests.status = 'declined'
  returning id into request_id;
  if request_id is null then raise exception 'A request for this exam is already waiting for your teacher.' using errcode = '23514'; end if;
  return request_id;
end;
$$;
revoke all on function public.request_missed_exam(uuid,text) from public, anon;
grant execute on function public.request_missed_exam(uuid,text) to authenticated;

create or replace function public.issue_quiz_access_code(target_request uuid default null, target_attempt uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller uuid := (select auth.uid()); q public.quizzes%rowtype; req public.missed_exam_requests%rowtype; a public.quiz_attempts%rowtype; code_value text; code_hash_value bytea; code_purpose text; target_student uuid; target_quiz uuid; target_request_id uuid; target_attempt_id uuid;
begin
  if (target_request is null) = (target_attempt is null) then raise exception 'Choose one student request or one locked attempt.' using errcode = '22023'; end if;
  if target_request is not null then
    select * into req from public.missed_exam_requests where id = target_request for update;
    if not found or req.status not in ('pending','code_issued') then raise exception 'This missed-exam request is no longer waiting for review.' using errcode = '23514'; end if;
    select * into q from public.quizzes where id = req.quiz_id;
    if q.activity_type <> 'exam' or q.published_at is null or not public.is_active_teacher_of(q.class_id) then raise exception 'Only the assigned teacher can approve this exam request.' using errcode = '42501'; end if;
    if not exists (select 1 from public.class_enrollments e join public.profiles p on p.id = e.student_id
      where e.class_id = q.class_id and e.student_id = req.student_id and e.status = 'enrolled' and p.role = 'student' and p.is_active) then
      raise exception 'The student is no longer enrolled in this class.' using errcode = '42501';
    end if;
    target_student := req.student_id; target_quiz := req.quiz_id; target_request_id := req.id; code_purpose := 'missed_exam';
  else
    select * into a from public.quiz_attempts where id = target_attempt for update;
    if not found or a.proctor_locked_at is null or a.status <> 'in_progress' then raise exception 'This attempt is not locked for teacher review.' using errcode = '23514'; end if;
    select * into q from public.quizzes where id = a.quiz_id;
    if not public.is_active_teacher_of(q.class_id) then raise exception 'Only the assigned teacher can issue a resume code.' using errcode = '42501'; end if;
    target_student := a.student_id; target_quiz := a.quiz_id; target_attempt_id := a.id; code_purpose := 'resume_locked_attempt';
  end if;
  update public.quiz_access_codes set consumed_at = now() where consumed_at is null and expires_at > now()
    and ((target_request_id is not null and request_id = target_request_id) or (target_attempt_id is not null and attempt_id = target_attempt_id));
  loop
    code_value := upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,10));
    code_hash_value := extensions.digest(code_value, 'sha256');
    exit when not exists (select 1 from public.quiz_access_codes c where c.code_hash = code_hash_value);
  end loop;
  insert into public.quiz_access_codes(quiz_id,student_id,issued_by,purpose,attempt_id,request_id,code_hash,expires_at)
    values (target_quiz,target_student,caller,code_purpose,target_attempt_id,target_request_id,code_hash_value,now()+interval '30 minutes');
  if target_request_id is not null then
    update public.missed_exam_requests set status = 'code_issued', reviewed_by = caller, reviewed_at = now() where id = target_request_id;
    insert into public.user_notifications(recipient_id,class_id,notification_type,title,message,event_key)
      values (target_student,q.class_id,'assessment','Your teacher approved a missed exam','Your teacher approved your request. Open Take Exam and enter the one-time code they gave you.','exam-code:'||target_request_id::text)
      on conflict (recipient_id,event_key) do update set created_at = now(), read_at = null;
  end if;
  return jsonb_build_object('code',code_value,'expires_at',now()+interval '30 minutes');
end;
$$;
revoke all on function public.issue_quiz_access_code(uuid,uuid) from public, anon;
grant execute on function public.issue_quiz_access_code(uuid,uuid) to authenticated;

create or replace function public.review_missed_exam_request(target_request uuid, approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare req public.missed_exam_requests%rowtype;
begin
  select * into req from public.missed_exam_requests where id = target_request for update;
  if not found or req.status <> 'pending' or not public.is_active_teacher_of(req.class_id) then raise exception 'This request is unavailable or you are not its assigned teacher.' using errcode = '42501'; end if;
  if approve then
    perform public.issue_quiz_access_code(req.id, null);
  else
    update public.missed_exam_requests set status = 'declined', reviewed_by = (select auth.uid()), reviewed_at = now() where id = req.id;
    insert into public.user_notifications(recipient_id,class_id,notification_type,title,message,event_key)
      values (req.student_id,req.class_id,'assessment','Missed-exam request update','Your teacher reviewed your request. Contact them if you need help.','exam-request-declined:'||req.id::text)
      on conflict (recipient_id,event_key) do update set created_at = now(), read_at = null;
  end if;
end;
$$;
revoke all on function public.review_missed_exam_request(uuid,boolean) from public, anon;
grant execute on function public.review_missed_exam_request(uuid,boolean) to authenticated;

drop function if exists public.redeem_quiz_access_code(text);
create or replace function public.redeem_quiz_access_code(target_code text, expected_attempt uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller uuid := (select auth.uid()); normalized text := upper(regexp_replace(coalesce(target_code,''),'[^A-Z0-9]','','g')); code_row public.quiz_access_codes%rowtype; q public.quizzes%rowtype; req public.missed_exam_requests%rowtype; a public.quiz_attempts%rowtype; next_attempt integer; maximum_score numeric; end_time timestamptz;
begin
  if length(normalized) <> 10 then raise exception 'Enter the 10-character code from your teacher.' using errcode = '22023'; end if;
  select * into code_row from public.quiz_access_codes c where c.code_hash = extensions.digest(normalized,'sha256') for update;
  if not found or code_row.student_id <> caller or code_row.consumed_at is not null or code_row.expires_at <= now() then raise exception 'This code is invalid, expired, already used, or belongs to another student.' using errcode = '42501'; end if;
  if expected_attempt is not null and (code_row.purpose <> 'resume_locked_attempt' or code_row.attempt_id is distinct from expected_attempt) then
    raise exception 'This code belongs to a different assessment attempt. It has not been used.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active) then raise exception 'An active student account is required.' using errcode = '42501'; end if;
  select * into q from public.quizzes where id = code_row.quiz_id;
  if not found or (q.activity_type <> 'exam' and code_row.purpose <> 'resume_locked_attempt') or q.published_at is null
     or (q.archived_at is not null and code_row.purpose not in ('missed_exam','resume_locked_attempt'))
     or not public.is_enrolled_student(q.class_id) then raise exception 'You no longer have access to this exam.' using errcode = '42501'; end if;
  if code_row.purpose = 'resume_locked_attempt' then
    select * into a from public.quiz_attempts where id = code_row.attempt_id for update;
    if not found or a.student_id <> caller or a.proctor_locked_at is null or a.status <> 'in_progress' then raise exception 'This attempt is no longer locked.' using errcode = '23514'; end if;
    end_time := now() + make_interval(secs => coalesce(a.proctor_remaining_seconds,0));
    update public.quiz_attempts set proctor_locked_at = null, proctor_remaining_seconds = null, ends_at = end_time where id = a.id;
  else
    select * into req from public.missed_exam_requests where id = code_row.request_id for update;
    if not found or req.student_id <> caller or req.status <> 'code_issued' then raise exception 'This missed-exam approval is no longer available.' using errcode = '23514'; end if;
    if exists (select 1 from public.quiz_attempts x where x.quiz_id = q.id and x.student_id = caller and x.status = 'in_progress') then raise exception 'Finish your current attempt before starting this exam.' using errcode = '23514'; end if;
    select coalesce(max(x.attempt_number),0)+1 into next_attempt from public.quiz_attempts x where x.quiz_id = q.id and x.student_id = caller;
    select coalesce(sum(qq.points),0) into maximum_score from public.quiz_questions qq where qq.quiz_id = q.id;
    if maximum_score <= 0 then raise exception 'This exam has no available questions. Contact your teacher.' using errcode = '23514'; end if;
    end_time := now() + make_interval(mins => q.time_limit_minutes);
    insert into public.quiz_attempts(quiz_id,student_id,attempt_number,ends_at,max_score)
      values (q.id,caller,next_attempt,end_time,maximum_score) returning * into a;
    update public.missed_exam_requests set status = 'completed', reviewed_at = now() where id = req.id;
  end if;
  update public.quiz_access_codes set consumed_at = now() where id = code_row.id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values (caller,case when code_row.purpose = 'missed_exam' then 'missed_exam_access_code_redeemed' else 'quiz_proctor_lock_released' end,'quiz_attempt',a.id,
      jsonb_build_object('quiz_id',q.id,'purpose',code_row.purpose,'access_code_id',code_row.id));
  return jsonb_build_object('quiz_id',q.id,'class_id',q.class_id,'attempt_id',a.id,'ends_at',end_time,'purpose',code_row.purpose);
end;
$$;
revoke all on function public.redeem_quiz_access_code(text,uuid) from public, anon;
grant execute on function public.redeem_quiz_access_code(text,uuid) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'quiz_attempts') then alter publication supabase_realtime add table public.quiz_attempts; end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'missed_exam_requests') then alter publication supabase_realtime add table public.missed_exam_requests; end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'quiz_proctor_flags') then alter publication supabase_realtime add table public.quiz_proctor_flags; end if;
  end if;
end $$;
