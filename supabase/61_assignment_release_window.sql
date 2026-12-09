-- Keep scheduled assignments closed to submissions until their release time.
-- Drafts may be prepared earlier, but new submissions and resubmissions are blocked.
create or replace function public.guard_assignment_submission_window()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assignment_row public.assignments%rowtype;
begin
  -- Grading and feedback updates do not change submitted_at and remain allowed.
  if tg_op = 'UPDATE' and new.submitted_at is not distinct from old.submitted_at then
    return new;
  end if;

  select * into assignment_row
  from public.assignments
  where id = new.assignment_id;

  if not found then
    raise exception 'Assignment not found.' using errcode = '22023';
  end if;
  if assignment_row.archived_at is not null then
    raise exception 'This assignment is closed.' using errcode = '22023';
  end if;
  if now() < assignment_row.assigned_at then
    raise exception 'This assignment is not open yet.' using errcode = '23514';
  end if;
  if now() > assignment_row.due_at and assignment_row.late_policy = 'reject_late' then
    raise exception 'The due date has passed and late work is not accepted.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_assignment_submission_window() from public;

drop trigger if exists assignment_submission_window_guard on public.assignment_submissions;
create trigger assignment_submission_window_guard
before insert or update on public.assignment_submissions
for each row execute function public.guard_assignment_submission_window();
