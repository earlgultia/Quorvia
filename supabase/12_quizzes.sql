-- Step 12: class question bank and timed multiple-choice quizzes.
create table if not exists public.question_bank (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  topic_id uuid references public.class_topics(id) on delete set null,
  author_id uuid not null references public.profiles(id) on delete restrict,
  prompt text not null check (length(trim(prompt)) between 1 and 8000),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  answer_index integer not null check (answer_index >= 0),
  explanation text not null default '' check (length(explanation) <= 4000),
  points numeric(8,2) not null default 1 check (points > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (answer_index < jsonb_array_length(options))
);
create index if not exists question_bank_class_created_idx on public.question_bank(class_id, created_at desc);
drop trigger if exists question_bank_set_updated_at on public.question_bank;
create trigger question_bank_set_updated_at before update on public.question_bank for each row execute function public.set_updated_at();

create or replace function public.validate_question_bank_entry()
returns trigger language plpgsql set search_path = ''
as $$
declare option_value jsonb; topic_class uuid;
begin
  if jsonb_typeof(new.options) <> 'array' or jsonb_array_length(new.options) < 2 or jsonb_array_length(new.options) > 6 then
    raise exception 'Questions need between two and six choices.' using errcode = '23514';
  end if;
  for option_value in select value from jsonb_array_elements(new.options) loop
    if jsonb_typeof(option_value) <> 'string' or length(trim(option_value #>> '{}')) = 0 then
      raise exception 'Each question choice must contain text.' using errcode = '23514';
    end if;
  end loop;
  if new.answer_index < 0 or new.answer_index >= jsonb_array_length(new.options) then
    raise exception 'Correct choice must match one of the available choices.' using errcode = '23514';
  end if;
  if new.topic_id is not null then
    select t.class_id into topic_class from public.class_topics t where t.id = new.topic_id;
    if topic_class is distinct from new.class_id then raise exception 'Question topic must belong to this class.' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists question_bank_validate_entry on public.question_bank;
create trigger question_bank_validate_entry before insert or update of class_id, topic_id, options, answer_index on public.question_bank for each row execute function public.validate_question_bank_entry();

create or replace function public.freeze_published_quiz_questions()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if exists (
    select 1 from public.quiz_questions qq join public.quizzes q on q.id = qq.quiz_id
    where qq.question_id = old.id and q.published_at is not null
  ) then raise exception 'Questions used by a published quiz cannot be edited. Add a new question instead.' using errcode = '23514'; end if;
  return new;
end;
$$;
drop trigger if exists question_bank_freeze_published on public.question_bank;
create trigger question_bank_freeze_published before update on public.question_bank for each row execute function public.freeze_published_quiz_questions();

create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  activity_type text not null default 'quiz' check (activity_type in ('quiz','exam')),
  topic_id uuid references public.class_topics(id) on delete set null,
  author_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (length(trim(title)) between 1 and 180),
  instructions text not null default '' check (length(instructions) <= 10000),
  opens_at timestamptz not null default now(),
  closes_at timestamptz not null,
  time_limit_minutes integer not null default 30 check (time_limit_minutes between 1 and 180),
  attempts_allowed integer not null default 1 check (attempts_allowed between 1 and 10),
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at > opens_at)
);
create index if not exists quizzes_class_open_idx on public.quizzes(class_id, opens_at, closes_at);
drop trigger if exists quizzes_set_updated_at on public.quizzes;
create trigger quizzes_set_updated_at before update on public.quizzes for each row execute function public.set_updated_at();

create or replace function public.validate_quiz_topic()
returns trigger language plpgsql set search_path = ''
as $$
declare topic_class uuid;
begin
  if new.topic_id is not null then
    select t.class_id into topic_class from public.class_topics t where t.id = new.topic_id;
    if topic_class is distinct from new.class_id then raise exception 'Quiz topic must belong to this class.' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists quizzes_validate_topic on public.quizzes;
create trigger quizzes_validate_topic before insert or update of class_id, topic_id on public.quizzes for each row execute function public.validate_quiz_topic();

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  question_id uuid not null references public.question_bank(id) on delete restrict,
  position integer not null check (position >= 0),
  points numeric(8,2) not null check (points > 0),
  unique (quiz_id, question_id),
  unique (quiz_id, position)
);
create index if not exists quiz_questions_order_idx on public.quiz_questions(quiz_id, position);

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  attempt_number integer not null check (attempt_number > 0),
  status text not null default 'in_progress' check (status in ('in_progress','submitted','expired')),
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  submitted_at timestamptz,
  score numeric(10,2),
  max_score numeric(10,2) not null check (max_score > 0),
  created_at timestamptz not null default now(),
  unique (quiz_id, student_id, attempt_number),
  check ((status = 'in_progress' and submitted_at is null and score is null) or (status <> 'in_progress' and submitted_at is not null and score is not null))
);
create index if not exists quiz_attempts_student_idx on public.quiz_attempts(student_id, quiz_id, attempt_number desc);

create table if not exists public.quiz_attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.question_bank(id) on delete restrict,
  selected_index integer not null check (selected_index >= 0),
  is_correct boolean not null,
  points_awarded numeric(8,2) not null check (points_awarded >= 0),
  answered_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

alter table public.question_bank enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_attempt_answers enable row level security;

drop policy if exists "Teachers manage class question bank" on public.question_bank;
create policy "Teachers manage class question bank" on public.question_bank for all to authenticated using (
  public.is_active_admin() or (author_id = (select auth.uid()) and public.is_active_teacher_of(class_id))
) with check (
  public.is_active_admin() or (author_id = (select auth.uid()) and public.is_active_teacher_of(class_id))
);
drop policy if exists "Class participants read quizzes" on public.quizzes;
create policy "Class participants read quizzes" on public.quizzes for select to authenticated using (
  (public.is_active_admin() or public.is_active_teacher_of(class_id) or public.is_enrolled_student(class_id))
  and (published_at is not null or author_id = (select auth.uid()) or public.is_active_admin())
);
drop policy if exists "Teachers manage quizzes" on public.quizzes;
create policy "Teachers manage quizzes" on public.quizzes for all to authenticated using (
  public.is_active_admin() or (author_id = (select auth.uid()) and public.is_active_teacher_of(class_id))
) with check (
  public.is_active_admin() or (author_id = (select auth.uid()) and public.is_active_teacher_of(class_id))
);
drop policy if exists "Teachers manage quiz questions" on public.quiz_questions;
create policy "Teachers manage quiz questions" on public.quiz_questions for all to authenticated using (
  public.is_active_admin() or exists (select 1 from public.quizzes q where q.id = quiz_id and (q.author_id = (select auth.uid()) and public.is_active_teacher_of(q.class_id)))
) with check (
  public.is_active_admin() or exists (
    select 1 from public.quizzes q join public.question_bank b on b.id = question_id
    where q.id = quiz_id and q.class_id = b.class_id and q.author_id = (select auth.uid()) and public.is_active_teacher_of(q.class_id)
  )
);
drop policy if exists "Students and teachers read quiz attempts" on public.quiz_attempts;
create policy "Students and teachers read quiz attempts" on public.quiz_attempts for select to authenticated using (
  student_id = (select auth.uid()) or public.is_active_admin() or exists (select 1 from public.quizzes q where q.id = quiz_id and public.is_active_teacher_of(q.class_id))
);
drop policy if exists "Teachers read quiz answers" on public.quiz_attempt_answers;
create policy "Teachers read quiz answers" on public.quiz_attempt_answers for select to authenticated using (
  public.is_active_admin() or exists (select 1 from public.quiz_attempts a join public.quizzes q on q.id = a.quiz_id where a.id = attempt_id and public.is_active_teacher_of(q.class_id))
);
revoke insert, update, delete on public.quiz_attempts, public.quiz_attempt_answers from anon, authenticated;
grant select on public.quiz_attempts to authenticated;
grant select on public.quiz_attempt_answers to authenticated;

create or replace function public.validate_quiz_question()
returns trigger language plpgsql set search_path = ''
as $$
declare q_class uuid; question_options jsonb; question_answer integer;
begin
  select b.class_id, b.options, b.answer_index into q_class, question_options, question_answer
  from public.question_bank b where b.id = new.question_id;
  if q_class is null then raise exception 'Question not found.' using errcode = '23503'; end if;
  if not exists (select 1 from public.quizzes q where q.id = new.quiz_id and q.class_id = q_class) then
    raise exception 'Quiz and question must belong to the same class.' using errcode = '23514';
  end if;
  if question_answer >= jsonb_array_length(question_options) then raise exception 'Question answer is invalid.' using errcode = '23514'; end if;
  return new;
end;
$$;
drop trigger if exists quiz_questions_validate_class on public.quiz_questions;
create trigger quiz_questions_validate_class before insert or update on public.quiz_questions for each row execute function public.validate_quiz_question();

create or replace function public.start_quiz_attempt(target_quiz uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare q public.quizzes%rowtype; caller uuid := (select auth.uid()); used_count integer; next_number integer; attempt_id uuid; deadline timestamptz; maximum numeric;
begin
  if caller is null then raise exception 'Sign in to start a quiz.' using errcode = '28000'; end if;
  select * into q from public.quizzes where id = target_quiz for update;
  if not found or q.published_at is null or q.archived_at is not null then raise exception 'Quiz is not available.' using errcode = '22023'; end if;
  if q.opens_at > now() or q.closes_at <= now() then raise exception 'This quiz is outside its available time window.' using errcode = '23514'; end if;
  if not exists (select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then raise exception 'Only enrolled students can start this quiz.' using errcode = '42501'; end if;
  select count(*), coalesce(max(a.attempt_number), 0) into used_count, next_number from public.quiz_attempts a where a.quiz_id = q.id and a.student_id = caller;
  if used_count >= q.attempts_allowed then raise exception 'You have used all allowed attempts.' using errcode = '23514'; end if;
  if exists (select 1 from public.quiz_attempts a where a.quiz_id = q.id and a.student_id = caller and a.status = 'in_progress') then
    raise exception 'You already have an attempt in progress.' using errcode = '23514';
  end if;
  select coalesce(sum(qq.points), 0) into maximum from public.quiz_questions qq where qq.quiz_id = q.id;
  if maximum <= 0 then raise exception 'Quiz has no questions.' using errcode = '23514'; end if;
  deadline := least(now() + make_interval(mins => q.time_limit_minutes), q.closes_at);
  insert into public.quiz_attempts(quiz_id, student_id, attempt_number, ends_at, max_score)
  values (q.id, caller, next_number + 1, deadline, maximum) returning id into attempt_id;
  return jsonb_build_object('attempt_id', attempt_id, 'ends_at', deadline, 'attempt_number', next_number + 1, 'max_score', maximum);
end;
$$;

create or replace function public.get_quiz_attempt_questions(target_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; result jsonb; class_id uuid;
begin
  select * into a from public.quiz_attempts where id = target_attempt;
  if not found or a.student_id <> (select auth.uid()) or a.status <> 'in_progress' then raise exception 'Quiz attempt is unavailable.' using errcode = '42501'; end if;
  select q.class_id into class_id from public.quizzes q where q.id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  select jsonb_agg(jsonb_build_object('question_id', b.id, 'prompt', b.prompt, 'options', b.options, 'points', qq.points, 'position', qq.position) order by qq.position)
  into result from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id where qq.quiz_id = a.quiz_id;
  return coalesce(result, '[]'::jsonb);
end;
$$;

create or replace function public.submit_quiz_attempt(target_attempt uuid, submitted_answers jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a public.quiz_attempts%rowtype; q public.quizzes%rowtype; item jsonb; qid uuid; chosen integer; bank public.question_bank%rowtype; question_points numeric; awarded numeric; correct boolean; total numeric := 0; answer_count integer := 0;
begin
  select * into a from public.quiz_attempts where id = target_attempt for update;
  if not found or a.student_id <> (select auth.uid()) then raise exception 'Quiz attempt not found.' using errcode = '42501'; end if;
  if a.status <> 'in_progress' then raise exception 'This quiz attempt was already submitted.' using errcode = '23514'; end if;
  if jsonb_typeof(submitted_answers) <> 'array' then raise exception 'Answers must be submitted as a list.' using errcode = '22023'; end if;
  if now() > a.ends_at then
    update public.quiz_attempts set status = 'expired', submitted_at = now(), score = 0 where id = a.id;
    return jsonb_build_object('status','expired','score',0,'max_score',a.max_score);
  end if;
  select * into q from public.quizzes where id = a.quiz_id;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(q.class_id) then raise exception 'You are no longer enrolled in this class.' using errcode = '42501'; end if;
  for item in select value from jsonb_array_elements(submitted_answers) loop
    qid := (item ->> 'question_id')::uuid;
    chosen := (item ->> 'selected_index')::integer;
    if exists (select 1 from public.quiz_attempt_answers aa where aa.attempt_id = a.id and aa.question_id = qid) then raise exception 'A question was answered more than once.' using errcode = '22023'; end if;
    select b.* into bank from public.quiz_questions qq join public.question_bank b on b.id = qq.question_id where qq.quiz_id = q.id and b.id = qid;
    if not found or chosen < 0 or chosen >= jsonb_array_length(bank.options) then raise exception 'An answer does not match this quiz.' using errcode = '22023'; end if;
    select qq.points into question_points from public.quiz_questions qq where qq.quiz_id = q.id and qq.question_id = qid;
    correct := chosen = bank.answer_index;
    awarded := case when correct then question_points else 0 end;
    total := total + awarded; answer_count := answer_count + 1;
    insert into public.quiz_attempt_answers(attempt_id, question_id, selected_index, is_correct, points_awarded)
    values (a.id, qid, chosen, correct, awarded);
  end loop;
  update public.quiz_attempts set status = 'submitted', submitted_at = now(), score = total where id = a.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'quiz_attempt_submitted', 'quiz_attempt', a.id, jsonb_build_object('quiz_id', q.id, 'score', total, 'max_score', a.max_score, 'answered', answer_count));
  return jsonb_build_object('status','submitted','score',total,'max_score',a.max_score,'answered',answer_count);
end;
$$;

revoke all on function public.validate_question_bank_entry() from public;
revoke all on function public.freeze_published_quiz_questions() from public;
revoke all on function public.validate_quiz_topic() from public;
revoke all on function public.validate_quiz_question() from public;
revoke all on function public.freeze_published_quiz_questions() from public;
revoke all on function public.start_quiz_attempt(uuid) from public;
revoke all on function public.get_quiz_attempt_questions(uuid) from public;
revoke all on function public.submit_quiz_attempt(uuid, jsonb) from public;
grant execute on function public.start_quiz_attempt(uuid) to authenticated;
grant execute on function public.get_quiz_attempt_questions(uuid) to authenticated;
grant execute on function public.submit_quiz_attempt(uuid, jsonb) to authenticated;
