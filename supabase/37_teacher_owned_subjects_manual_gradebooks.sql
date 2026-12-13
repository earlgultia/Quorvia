-- Step 37: teacher-owned subjects and teacher-controlled class setup.
-- Academic year, semester, and grading-period tables stay in place for existing records,
-- but new classes, activities, and grade snapshots no longer depend on them.

alter table public.subjects add column if not exists teacher_id uuid references public.profiles(id) on delete cascade;

alter table public.subjects drop constraint if exists subjects_name_key;
alter table public.subjects drop constraint if exists subjects_code_key;
create unique index if not exists subjects_teacher_name_unique
  on public.subjects(teacher_id, lower(name)) where teacher_id is not null;
create unique index if not exists subjects_teacher_code_unique
  on public.subjects(teacher_id, upper(code)) where teacher_id is not null and code is not null;

-- Give each teacher one deterministic private copy of every legacy subject used
-- by their classes. Legacy names/codes were not necessarily case-insensitively
-- unique, so only the first subject name is copied and colliding codes are left null.
with class_subjects as (
  select distinct c.teacher_id, c.subject_id
  from public.classes c
  where c.teacher_id is not null and c.subject_id is not null
), legacy_candidates as (
  select cs.teacher_id, s.id as subject_id, s.name, s.code, s.description,
    row_number() over (partition by cs.teacher_id, lower(s.name) order by s.id) as name_rank,
    row_number() over (partition by cs.teacher_id, upper(s.code) order by s.id) as code_rank
  from class_subjects cs
  join public.subjects s on s.id = cs.subject_id
  where s.teacher_id is null
)
insert into public.subjects(teacher_id, name, code, description)
select candidate.teacher_id, candidate.name,
  case
    when candidate.code is null or candidate.code_rank > 1 then null
    when exists (
      select 1 from public.subjects owned_code
      where owned_code.teacher_id = candidate.teacher_id
        and upper(owned_code.code) = upper(candidate.code)
    ) then null
    else candidate.code
  end,
  candidate.description
from legacy_candidates candidate
where candidate.name_rank = 1
  and not exists (
    select 1 from public.subjects owned_name
    where owned_name.teacher_id = candidate.teacher_id
      and lower(owned_name.name) = lower(candidate.name)
  );

update public.classes c set subject_id = owned.id
from public.subjects old_subject
join public.subjects owned on owned.teacher_id is not null and lower(owned.name) = lower(old_subject.name)
where c.subject_id = old_subject.id and old_subject.teacher_id is null and owned.teacher_id = c.teacher_id;

drop policy if exists "Subjects readable by signed-in users" on public.subjects;
drop policy if exists "Admins manage subjects" on public.subjects;
drop policy if exists "Teachers manage their own subjects" on public.subjects;
create policy "Teachers manage their own subjects" on public.subjects for all to authenticated
  using (teacher_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'teacher' and p.is_active
  ))
  with check (teacher_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'teacher' and p.is_active
  ));
drop policy if exists "Read subjects attached to accessible classes" on public.subjects;
create policy "Read subjects attached to accessible classes" on public.subjects for select to authenticated using (
  exists (select 1 from public.classes c where c.subject_id = subjects.id
    and (public.is_active_teacher_of(c.id) or (c.is_active and c.archived_at is null and public.is_enrolled_student(c.id))))
);

create or replace function public.validate_class_teacher_subject()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.subject_id is not null and not exists (
    select 1 from public.subjects s where s.id = new.subject_id and s.teacher_id = new.teacher_id
  ) then
    raise exception 'Choose one of your own subjects for this class.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists classes_validate_teacher_subject on public.classes;
create trigger classes_validate_teacher_subject before insert or update of teacher_id, subject_id on public.classes
  for each row execute function public.validate_class_teacher_subject();
revoke all on function public.validate_class_teacher_subject() from public;

-- Only the teacher who owns a class can manage it or its enrollment.
drop policy if exists "Users read their classes" on public.classes;
drop policy if exists "Teachers and enrolled students read classes" on public.classes;
create policy "Teachers and enrolled students read classes" on public.classes for select to authenticated using (
  public.is_active_teacher_of(id) or (is_active and archived_at is null and public.is_enrolled_student(id))
);
drop policy if exists "Teachers update their classes" on public.classes;
create policy "Teachers update their classes" on public.classes for update to authenticated
  using (public.is_active_teacher_of(id)) with check (public.is_active_teacher_of(id));
drop policy if exists "Admins delete classes" on public.classes;

drop policy if exists "Users read relevant enrollments" on public.class_enrollments;
create policy "Users read relevant enrollments" on public.class_enrollments for select to authenticated using (
  student_id = (select auth.uid()) or public.is_active_teacher_of(class_id)
);
drop policy if exists "Teachers and admins manage enrollments" on public.class_enrollments;
drop policy if exists "Teachers manage enrollments" on public.class_enrollments;
create policy "Teachers manage enrollments" on public.class_enrollments for all to authenticated
  using (public.is_active_teacher_of(class_id)) with check (public.is_active_teacher_of(class_id));

-- Academic calendars are no longer part of the Super Admin workflow.
drop policy if exists "Admins manage academic years" on public.academic_years;
drop policy if exists "Admins manage semesters" on public.semesters;
drop policy if exists "Admins manage grading periods" on public.grading_periods;
revoke execute on function public.admin_update_class(uuid, text, uuid, uuid, uuid, uuid, text, text, text, text, boolean) from authenticated;
revoke execute on function public.admin_create_class(uuid, text, uuid, uuid, uuid, text, text, text, text, boolean) from authenticated;
revoke execute on function public.save_school_grading_policy(numeric, jsonb) from authenticated;

create or replace function public.admin_review_enrollment(target_enrollment uuid, approve boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare enrollment public.class_enrollments%rowtype; next_status text;
begin
  select * into enrollment from public.class_enrollments where id = target_enrollment for update;
  if not found then raise exception 'Enrollment request not found.' using errcode = '22023'; end if;
  if not public.is_active_teacher_of(enrollment.class_id) then
    raise exception 'Only the assigned teacher can review this class request.' using errcode = '42501';
  end if;
  if enrollment.status <> 'pending' then raise exception 'This enrollment request has already been reviewed.' using errcode = '23514'; end if;
  next_status := case when approve then 'enrolled' else 'rejected' end;
  update public.class_enrollments set status = next_status, enrolled_at = case when approve then now() else null end where id = target_enrollment;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), case when approve then 'enrollment_approved' else 'enrollment_rejected' end,
    'class_enrollment', target_enrollment, jsonb_build_object('class_id', enrollment.class_id, 'student_id', enrollment.student_id));
  return next_status;
end;
$$;

create or replace function public.set_class_active(target_class uuid, make_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare old_active boolean;
begin
  select c.is_active into old_active from public.classes c where c.id = target_class for update;
  if not found then raise exception 'Class not found.' using errcode = '22023'; end if;
  if not public.is_active_teacher_of(target_class) then
    raise exception 'Only the assigned teacher can manage this class.' using errcode = '42501';
  end if;
  update public.classes set is_active = make_active, archived_at = case when make_active then null else now() end where id = target_class;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), case when make_active then 'class_reopened' else 'class_archived' end,
    'class', target_class, jsonb_build_object('was_active', old_active, 'is_active', make_active));
end;
$$;
revoke all on function public.admin_review_enrollment(uuid, boolean) from public;
revoke all on function public.set_class_active(uuid, boolean) from public;
grant execute on function public.admin_review_enrollment(uuid, boolean) to authenticated;
grant execute on function public.set_class_active(uuid, boolean) to authenticated;

create or replace function public.guard_teacher_gradebook_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_class uuid;
begin
  target_class := case when tg_op = 'DELETE' then old.class_id else new.class_id end;
  if not public.is_active_teacher_of(target_class) then
    raise exception 'Only the assigned teacher can change this class gradebook.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists class_gradebook_settings_teacher_guard on public.class_gradebook_settings;
create trigger class_gradebook_settings_teacher_guard before insert or update or delete on public.class_gradebook_settings
  for each row execute function public.guard_teacher_gradebook_write();
drop trigger if exists class_published_grades_teacher_guard on public.class_published_grades;
create trigger class_published_grades_teacher_guard before insert or update or delete on public.class_published_grades
  for each row execute function public.guard_teacher_gradebook_write();
revoke all on function public.guard_teacher_gradebook_write() from public;

-- New class grade snapshots are published as one teacher-triggered, class-wide result.
-- Legacy period-specific records remain readable from their stored history.
