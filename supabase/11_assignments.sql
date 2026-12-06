-- Step 11: assignments, secure student submissions, private upload bucket, and grading RPC.
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  topic_id uuid references public.class_topics(id) on delete set null,
  author_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (length(trim(title)) between 1 and 180),
  instructions text not null default '' check (length(instructions) <= 20000),
  description text not null default '' check (length(description) <= 5000),
  max_points numeric(8,2) not null check (max_points > 0),
  assigned_at timestamptz not null default now(),
  due_at timestamptz not null,
  submission_type text not null default 'text_response' check (submission_type in ('text_response','file_upload','link_submission','any')),
  late_policy text not null default 'mark_late' check (late_policy in ('allow_late','mark_late','reject_late')),
  allow_resubmission boolean not null default false,
  published_at timestamptz not null default now(),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_at > assigned_at)
);
create index if not exists assignments_class_due_idx on public.assignments(class_id, due_at);
create index if not exists assignments_topic_idx on public.assignments(topic_id);
drop trigger if exists assignments_set_updated_at on public.assignments;
create trigger assignments_set_updated_at before update on public.assignments for each row execute function public.set_updated_at();

create table if not exists public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  response_text text check (response_text is null or length(response_text) <= 20000),
  response_url text,
  storage_path text,
  file_name text,
  mime_type text,
  size_bytes bigint,
  status text not null default 'submitted' check (status in ('submitted','returned')),
  score numeric(8,2),
  feedback text check (feedback is null or length(feedback) <= 10000),
  is_late boolean not null default false,
  submitted_at timestamptz not null default now(),
  returned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id),
  check ((storage_path is null and file_name is null and mime_type is null and size_bytes is null)
      or (storage_path is not null and file_name is not null and mime_type is not null and size_bytes between 1 and 26214400)),
  check (response_url is null or response_url ~* '^https?://'),
  check (score is null or score >= 0),
  check ((status = 'returned' and score is not null and returned_at is not null) or (status = 'submitted' and returned_at is null))
);
create index if not exists assignment_submissions_assignment_idx on public.assignment_submissions(assignment_id, submitted_at desc);
create index if not exists assignment_submissions_student_idx on public.assignment_submissions(student_id, submitted_at desc);
drop trigger if exists assignment_submissions_set_updated_at on public.assignment_submissions;
create trigger assignment_submissions_set_updated_at before update on public.assignment_submissions for each row execute function public.set_updated_at();

create or replace function public.validate_assignment_topic()
returns trigger language plpgsql set search_path = ''
as $$
declare topic_class uuid;
begin
  if new.topic_id is not null then
    select t.class_id into topic_class from public.class_topics t where t.id = new.topic_id;
    if topic_class is distinct from new.class_id then raise exception 'The selected topic must belong to this class.' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists assignments_validate_topic on public.assignments;
create trigger assignments_validate_topic before insert or update of class_id, topic_id on public.assignments for each row execute function public.validate_assignment_topic();

alter table public.assignments enable row level security;
alter table public.assignment_submissions enable row level security;
drop policy if exists "Class members read published assignments" on public.assignments;
create policy "Class members read published assignments" on public.assignments for select to authenticated using (
  (public.is_active_admin() or public.is_active_teacher_of(class_id) or public.is_enrolled_student(class_id))
  and (published_at <= now() or author_id = (select auth.uid()) or public.is_active_admin())
);
drop policy if exists "Teachers manage assignments" on public.assignments;
create policy "Teachers manage assignments" on public.assignments for all to authenticated using (
  public.is_active_admin() or (author_id = (select auth.uid()) and public.is_active_teacher_of(class_id))
) with check (
  public.is_active_admin() or (author_id = (select auth.uid()) and public.is_active_teacher_of(class_id))
);
drop policy if exists "Students and class teachers read submissions" on public.assignment_submissions;
create policy "Students and class teachers read submissions" on public.assignment_submissions for select to authenticated using (
  student_id = (select auth.uid()) or public.is_active_admin() or exists (
    select 1 from public.assignments a where a.id = assignment_id and public.is_active_teacher_of(a.class_id)
  )
);
revoke insert, update, delete on public.assignment_submissions from anon, authenticated;
grant select on public.assignment_submissions to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('assignment-submissions', 'assignment-submissions', false, 26214400,
  array['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.assignment_file_class(path text)
returns uuid language plpgsql immutable set search_path = ''
as $$ begin return split_part(path, '/', 1)::uuid; exception when invalid_text_representation then return null; end; $$;
create or replace function public.assignment_file_assignment(path text)
returns uuid language plpgsql immutable set search_path = ''
as $$ begin return split_part(path, '/', 2)::uuid; exception when invalid_text_representation then return null; end; $$;
create or replace function public.assignment_file_student(path text)
returns uuid language plpgsql immutable set search_path = ''
as $$ begin return split_part(path, '/', 3)::uuid; exception when invalid_text_representation then return null; end; $$;
revoke all on function public.assignment_file_class(text) from public;
revoke all on function public.assignment_file_assignment(text) from public;
revoke all on function public.assignment_file_student(text) from public;
grant execute on function public.assignment_file_class(text) to authenticated;
grant execute on function public.assignment_file_assignment(text) to authenticated;
grant execute on function public.assignment_file_student(text) to authenticated;

create or replace function public.can_upload_assignment_file(path text, byte_count bigint, content_type text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select byte_count between 1 and 26214400
    and content_type = any(array['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
    and public.assignment_file_student(path) = (select auth.uid())
    and public.is_enrolled_student(public.assignment_file_class(path))
    and exists (
      select 1 from public.assignments a
      where a.id = public.assignment_file_assignment(path)
        and a.class_id = public.assignment_file_class(path)
        and a.published_at <= now() and a.archived_at is null
        and a.submission_type in ('file_upload','any')
        and (a.due_at >= now() or a.late_policy <> 'reject_late')
    )
$$;
create or replace function public.can_read_assignment_file(path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.assignment_submissions s join public.assignments a on a.id = s.assignment_id
    where s.storage_path = path and a.id = public.assignment_file_assignment(path)
      and a.class_id = public.assignment_file_class(path)
      and (public.is_active_admin() or public.is_active_teacher_of(a.class_id)
        or (s.student_id = (select auth.uid()) and public.is_enrolled_student(a.class_id)))
  )
$$;
create or replace function public.can_delete_assignment_file(path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_active_admin() or public.assignment_file_student(path) = (select auth.uid())
    or public.is_active_teacher_of(public.assignment_file_class(path))
$$;
revoke all on function public.can_upload_assignment_file(text, bigint, text) from public;
revoke all on function public.can_read_assignment_file(text) from public;
revoke all on function public.can_delete_assignment_file(text) from public;
grant execute on function public.can_upload_assignment_file(text, bigint, text) to authenticated;
grant execute on function public.can_read_assignment_file(text) to authenticated;
grant execute on function public.can_delete_assignment_file(text) to authenticated;

drop policy if exists "Assignment participants read submission files" on storage.objects;
create policy "Assignment participants read submission files" on storage.objects for select to authenticated using (
  bucket_id = 'assignment-submissions' and public.can_read_assignment_file(name)
);
drop policy if exists "Students upload own assignment files" on storage.objects;
create policy "Students upload own assignment files" on storage.objects for insert to authenticated with check (
  bucket_id = 'assignment-submissions' and public.can_upload_assignment_file(name, (metadata ->> 'size')::bigint, metadata ->> 'mimetype')
);
drop policy if exists "Assignment owners and teachers delete files" on storage.objects;
create policy "Assignment owners and teachers delete files" on storage.objects for delete to authenticated using (
  bucket_id = 'assignment-submissions' and public.can_delete_assignment_file(name)
);

create or replace function public.submit_assignment_work(
  target_assignment uuid, entered_text text, entered_url text, uploaded_path text,
  uploaded_name text, uploaded_mime text, uploaded_size bigint
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare a public.assignments%rowtype; caller uuid := (select auth.uid()); existing public.assignment_submissions%rowtype; late boolean; result_id uuid;
begin
  if caller is null then raise exception 'Sign in to submit work.' using errcode = '28000'; end if;
  select * into a from public.assignments where id = target_assignment;
  if not found or a.published_at > now() or a.archived_at is not null then raise exception 'Assignment is not available.' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles p where p.id = caller and p.role = 'student' and p.is_active)
     or not public.is_enrolled_student(a.class_id) then raise exception 'Only enrolled students can submit this assignment.' using errcode = '42501'; end if;
  late := now() > a.due_at;
  if late and a.late_policy = 'reject_late' then raise exception 'The due date has passed and late work is not accepted.' using errcode = '23514'; end if;
  if a.submission_type = 'text_response' and (length(trim(coalesce(entered_text, ''))) = 0 or entered_url is not null or uploaded_path is not null) then raise exception 'Submit a text response for this assignment.' using errcode = '23514'; end if;
  if a.submission_type = 'link_submission' and (entered_url is null or entered_url !~* '^https?://' or entered_text is not null or uploaded_path is not null) then raise exception 'Submit a valid web link for this assignment.' using errcode = '23514'; end if;
  if a.submission_type = 'file_upload' and (uploaded_path is null or entered_text is not null or entered_url is not null) then raise exception 'Upload a file for this assignment.' using errcode = '23514'; end if;
  if a.submission_type = 'any' and length(trim(coalesce(entered_text, ''))) = 0 and entered_url is null and uploaded_path is null then raise exception 'Add a text response, link, or file.' using errcode = '23514'; end if;
  if entered_text is not null and length(entered_text) > 20000 then raise exception 'Text response is too long.' using errcode = '23514'; end if;
  if entered_url is not null and entered_url !~* '^https?://' then raise exception 'Enter a valid http or https link.' using errcode = '23514'; end if;
  if uploaded_path is not null then
    if public.assignment_file_class(uploaded_path) is distinct from a.class_id
       or public.assignment_file_assignment(uploaded_path) is distinct from a.id
       or public.assignment_file_student(uploaded_path) is distinct from caller
       or uploaded_size not between 1 and 26214400 then raise exception 'File does not belong to this submission or exceeds 25 MB.' using errcode = '23514'; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'assignment-submissions' and o.name = uploaded_path) then raise exception 'Uploaded file was not found.' using errcode = '23514'; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'assignment-submissions' and o.name = uploaded_path
      and (o.metadata ->> 'size')::bigint = uploaded_size and o.metadata ->> 'mimetype' = uploaded_mime) then
      raise exception 'Uploaded file details do not match the submission.' using errcode = '23514';
    end if;
  end if;
  select * into existing from public.assignment_submissions where assignment_id = a.id and student_id = caller for update;
  if found then
    if not a.allow_resubmission then raise exception 'This assignment does not allow resubmissions.' using errcode = '23514'; end if;
    result_id := existing.id;
    update public.assignment_submissions set response_text = nullif(entered_text, ''), response_url = entered_url,
      storage_path = uploaded_path, file_name = uploaded_name, mime_type = uploaded_mime, size_bytes = uploaded_size,
      status = 'submitted', score = null, feedback = null, returned_at = null,
      is_late = late and a.late_policy = 'mark_late', submitted_at = now()
    where id = existing.id;
  else
    insert into public.assignment_submissions(assignment_id, student_id, response_text, response_url, storage_path, file_name, mime_type, size_bytes, is_late)
    values (a.id, caller, nullif(entered_text, ''), entered_url, uploaded_path, uploaded_name, uploaded_mime, uploaded_size, late and a.late_policy = 'mark_late')
    returning id into result_id;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (caller, 'assignment_submitted', 'assignment_submission', result_id, jsonb_build_object('assignment_id', a.id, 'is_late', late));
  return result_id;
end;
$$;

create or replace function public.return_assignment_grade(target_submission uuid, awarded_score numeric, teacher_feedback text)
returns void language plpgsql security definer set search_path = ''
as $$
declare s public.assignment_submissions%rowtype; maximum numeric;
begin
  select sub.* into s from public.assignment_submissions sub where sub.id = target_submission for update;
  if not found then raise exception 'Submission not found.' using errcode = '22023'; end if;
  if not public.is_active_admin() and not exists (
    select 1 from public.assignments a where a.id = s.assignment_id and public.is_active_teacher_of(a.class_id)
  ) then raise exception 'You are not authorized to grade this submission.' using errcode = '42501'; end if;
  select a.max_points into maximum from public.assignments a where a.id = s.assignment_id;
  if awarded_score < 0 or awarded_score > maximum then raise exception 'Score must be between zero and the assignment maximum.' using errcode = '23514'; end if;
  if length(coalesce(teacher_feedback, '')) > 10000 then raise exception 'Feedback is too long.' using errcode = '23514'; end if;
  update public.assignment_submissions set score = awarded_score, feedback = nullif(teacher_feedback, ''), status = 'returned', returned_at = now() where id = s.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'assignment_grade_returned', 'assignment_submission', s.id,
    jsonb_build_object('assignment_id', s.assignment_id, 'student_id', s.student_id, 'score', awarded_score));
end;
$$;
revoke all on function public.submit_assignment_work(uuid, text, text, text, text, text, bigint) from public;
revoke all on function public.return_assignment_grade(uuid, numeric, text) from public;
grant execute on function public.submit_assignment_work(uuid, text, text, text, text, text, bigint) to authenticated;
grant execute on function public.return_assignment_grade(uuid, numeric, text) to authenticated;
