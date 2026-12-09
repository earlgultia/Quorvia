-- Step 60: let students keep an uploaded assignment file in their private draft.
-- Run after steps 11 and 59.

alter table public.assignment_submission_drafts
  add column if not exists storage_path text,
  add column if not exists file_name text,
  add column if not exists mime_type text,
  add column if not exists size_bytes bigint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'assignment_drafts_file_metadata_check'
      and conrelid = 'public.assignment_submission_drafts'::regclass
  ) then
    alter table public.assignment_submission_drafts
      add constraint assignment_drafts_file_metadata_check check (
        (storage_path is null and file_name is null and mime_type is null and size_bytes is null)
        or (storage_path is not null and file_name is not null and mime_type is not null and size_bytes between 1 and 26214400)
      );
  end if;
end $$;

create or replace function public.can_read_assignment_file(path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.assignment_submissions s join public.assignments a on a.id = s.assignment_id
    where s.storage_path = path and a.id = public.assignment_file_assignment(path)
      and a.class_id = public.assignment_file_class(path)
      and (public.is_active_admin() or public.is_active_teacher_of(a.class_id)
        or (s.student_id = (select auth.uid()) and public.is_enrolled_student(a.class_id)))
  ) or exists (
    select 1 from public.assignment_submission_drafts d join public.assignments a on a.id = d.assignment_id
    where d.storage_path = path and a.id = public.assignment_file_assignment(path)
      and a.class_id = public.assignment_file_class(path)
      and d.student_id = (select auth.uid()) and public.is_enrolled_student(a.class_id)
  )
$$;

revoke all on function public.can_read_assignment_file(text) from public;
grant execute on function public.can_read_assignment_file(text) to authenticated;
