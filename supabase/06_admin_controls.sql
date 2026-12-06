-- Step 6: audited administrator controls and database integrity.
-- Direct student inserts are removed; code joins use join_class_with_code() from step 5.
drop policy if exists "Students request enrollment" on public.class_enrollments;

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id) on delete set null,
  action text not null, entity_type text not null, entity_id uuid,
  details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);
alter table public.audit_logs enable row level security;
drop policy if exists "Admins read audit logs" on public.audit_logs;
create policy "Admins read audit logs" on public.audit_logs for select to authenticated using (public.is_active_admin());
revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;

create or replace function public.admin_set_profile_access(target_user uuid, next_role public.app_role, next_active boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare current_profile public.profiles%rowtype;
begin
  if not public.is_active_admin() then raise exception 'Super admin access required.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(728194531);
  select * into current_profile from public.profiles where id = target_user for update;
  if not found then raise exception 'Profile not found.' using errcode = '22023'; end if;
  if target_user = (select auth.uid()) and (next_role <> current_profile.role or not next_active) then
    raise exception 'You cannot remove your own admin access or deactivate your own account.' using errcode = '42501';
  end if;
  if current_profile.role = 'super_admin' and current_profile.is_active and (next_role <> 'super_admin' or not next_active)
     and not exists (select 1 from public.profiles p where p.id <> target_user and p.role = 'super_admin' and p.is_active) then
    raise exception 'At least one active super admin must remain.' using errcode = '23514';
  end if;
  update public.profiles set role = next_role, is_active = next_active where id = target_user;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'profile_access_changed', 'profile', target_user,
    jsonb_build_object('old_role', current_profile.role, 'new_role', next_role, 'old_active', current_profile.is_active, 'new_active', next_active));
end;
$$;
revoke all on function public.admin_set_profile_access(uuid, public.app_role, boolean) from public;
grant execute on function public.admin_set_profile_access(uuid, public.app_role, boolean) to authenticated;

create or replace function public.validate_academic_dates()
returns trigger language plpgsql set search_path = ''
as $$
declare parent_year uuid; parent_start date; parent_end date;
begin
  if tg_table_name = 'semesters' then
    select starts_on, ends_on into parent_start, parent_end from public.academic_years where id = new.academic_year_id;
    if new.starts_on < parent_start or new.ends_on > parent_end then raise exception 'Semester dates must fit inside the selected academic year.' using errcode = '23514'; end if;
  elsif tg_table_name = 'grading_periods' then
    select s.starts_on, s.ends_on into parent_start, parent_end from public.semesters s where s.id = new.semester_id;
    if new.starts_on < parent_start or new.ends_on > parent_end then raise exception 'Grading period dates must fit inside the selected semester.' using errcode = '23514'; end if;
  elsif tg_table_name = 'classes' and new.semester_id is not null then
    select academic_year_id into parent_year from public.semesters where id = new.semester_id;
    if new.academic_year_id is distinct from parent_year then raise exception 'The class academic year must match its semester.' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists semesters_validate_dates on public.semesters;
create trigger semesters_validate_dates before insert or update of academic_year_id, starts_on, ends_on on public.semesters for each row execute function public.validate_academic_dates();
drop trigger if exists grading_periods_validate_dates on public.grading_periods;
create trigger grading_periods_validate_dates before insert or update of semester_id, starts_on, ends_on on public.grading_periods for each row execute function public.validate_academic_dates();
drop trigger if exists classes_validate_academic_year on public.classes;
create trigger classes_validate_academic_year before insert or update of semester_id, academic_year_id on public.classes for each row execute function public.validate_academic_dates();

-- Extend legacy 8-character codes to the public QUOR- format.
update public.classes set enrollment_code = public.generate_enrollment_code()
where enrollment_code !~ '^QUOR-[A-F0-9]{8}$';

create or replace function public.admin_review_enrollment(target_enrollment uuid, approve boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare enrollment public.class_enrollments%rowtype; next_status text;
begin
  select * into enrollment from public.class_enrollments where id = target_enrollment for update;
  if not found then raise exception 'Enrollment request not found.' using errcode = '22023'; end if;
  if enrollment.status <> 'pending' then raise exception 'This enrollment request has already been reviewed.' using errcode = '23514'; end if;
  if not public.is_active_admin() and not public.is_active_teacher_of(enrollment.class_id) then raise exception 'You are not authorized to review this class.' using errcode = '42501'; end if;
  next_status := case when approve then 'enrolled' else 'rejected' end;
  update public.class_enrollments set status = next_status, enrolled_at = case when approve then now() else null end where id = target_enrollment;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), case when approve then 'enrollment_approved' else 'enrollment_rejected' end, 'class_enrollment', target_enrollment,
    jsonb_build_object('class_id', enrollment.class_id, 'student_id', enrollment.student_id));
  return next_status;
end;
$$;
create or replace function public.set_class_active(target_class uuid, make_active boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare old_active boolean;
begin
  select c.is_active into old_active from public.classes c where c.id = target_class for update;
  if not found then raise exception 'Class not found.' using errcode = '22023'; end if;
  if not public.is_active_admin() and not public.is_active_teacher_of(target_class) then raise exception 'You are not authorized to manage this class.' using errcode = '42501'; end if;
  update public.classes set is_active = make_active, archived_at = case when make_active then null else now() end where id = target_class;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), case when make_active then 'class_reopened' else 'class_archived' end, 'class', target_class,
    jsonb_build_object('was_active', old_active, 'is_active', make_active));
end;
$$;
revoke all on function public.admin_review_enrollment(uuid, boolean) from public;
revoke all on function public.set_class_active(uuid, boolean) from public;
grant execute on function public.admin_review_enrollment(uuid, boolean) to authenticated;
grant execute on function public.set_class_active(uuid, boolean) to authenticated;
