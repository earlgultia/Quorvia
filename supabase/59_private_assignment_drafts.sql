-- Step 59: let students privately save in-progress text and link responses.
-- Run after step 11.

create table if not exists public.assignment_submission_drafts (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  response_text text check (response_text is null or length(response_text) <= 20000),
  response_url text check (response_url is null or (length(response_url) <= 2048 and response_url ~* '^https?://')),
  updated_at timestamptz not null default now(),
  primary key (assignment_id, student_id)
);

create index if not exists assignment_submission_drafts_student_idx
  on public.assignment_submission_drafts(student_id, updated_at desc);

drop trigger if exists assignment_submission_drafts_set_updated_at on public.assignment_submission_drafts;
create trigger assignment_submission_drafts_set_updated_at
  before update on public.assignment_submission_drafts
  for each row execute function public.set_updated_at();

alter table public.assignment_submission_drafts enable row level security;
revoke all on public.assignment_submission_drafts from anon, authenticated;
grant select, insert, update, delete on public.assignment_submission_drafts to authenticated;

drop policy if exists "Students read own assignment drafts" on public.assignment_submission_drafts;
create policy "Students read own assignment drafts" on public.assignment_submission_drafts
  for select to authenticated using (
    student_id = (select auth.uid())
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and public.is_enrolled_student(a.class_id)
    )
  );

drop policy if exists "Students save own assignment drafts" on public.assignment_submission_drafts;
create policy "Students save own assignment drafts" on public.assignment_submission_drafts
  for insert to authenticated with check (
    student_id = (select auth.uid())
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.published_at <= now() and a.archived_at is null
        and public.is_enrolled_student(a.class_id)
    )
  );

drop policy if exists "Students update own assignment drafts" on public.assignment_submission_drafts;
create policy "Students update own assignment drafts" on public.assignment_submission_drafts
  for update to authenticated using (
    student_id = (select auth.uid())
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.published_at <= now() and a.archived_at is null
        and public.is_enrolled_student(a.class_id)
    )
  ) with check (
    student_id = (select auth.uid())
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.published_at <= now() and a.archived_at is null
        and public.is_enrolled_student(a.class_id)
    )
  );

drop policy if exists "Students delete own assignment drafts" on public.assignment_submission_drafts;
create policy "Students delete own assignment drafts" on public.assignment_submission_drafts
  for delete to authenticated using (student_id = (select auth.uid()));
