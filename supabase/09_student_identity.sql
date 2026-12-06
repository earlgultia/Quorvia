-- Step 9: student signup identity fields and teacher-only admin invitations.
alter table public.profiles add column if not exists middle_name text not null default '';

-- Existing student accounts without a school ID receive a temporary migration value.
-- Admins should replace these values with the IDs printed on school records.
update public.profiles
set student_number = 'LEGACY-' || upper(substr(replace(id::text, '-', ''), 1, 16))
where role = 'student' and (student_number is null or length(trim(student_number)) = 0);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_students_require_student_number'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles add constraint profiles_students_require_student_number
      check (role <> 'student' or (student_number is not null and length(trim(student_number)) > 0));
  end if;
end $$;

-- Student signups must provide a school ID. Auth invitations are trusted teacher
-- creation, because only the service-role invite function can create them.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare new_role public.app_role; school_id text;
begin
  if new.invited_at is not null then
    new_role := 'teacher';
    school_id := null;
  else
    new_role := 'student';
    school_id := nullif(upper(trim(new.raw_user_meta_data ->> 'student_number')), '');
    if school_id is null then
      raise exception 'Student ID is required to create a student account.' using errcode = '23514';
    end if;
    if length(trim(coalesce(new.raw_user_meta_data ->> 'first_name', ''))) = 0
       or length(trim(coalesce(new.raw_user_meta_data ->> 'last_name', ''))) = 0 then
      raise exception 'First and last name are required to create a student account.' using errcode = '23514';
    end if;
  end if;
  insert into public.profiles (id, role, student_number, first_name, middle_name, last_name)
  values (
    new.id, new_role, school_id,
    coalesce(trim(new.raw_user_meta_data ->> 'first_name'), ''),
    coalesce(trim(new.raw_user_meta_data ->> 'middle_name'), ''),
    coalesce(trim(new.raw_user_meta_data ->> 'last_name'), '')
  ) on conflict (id) do nothing;
  return new;
end;
$$;

-- Existing rows created by the old signup trigger are retained; new registrations
-- use the required Student ID and middle-name fields above.


create or replace function public.admin_set_student_number(target_user uuid, entered_student_id text)
returns void language plpgsql security definer set search_path = ''
as $$
declare old_value text; normalized text := upper(trim(entered_student_id));
begin
  if not public.is_active_admin() then raise exception 'Super admin access required.' using errcode = '42501'; end if;
  if length(normalized) < 1 or length(normalized) > 50 then raise exception 'Student ID must be 1–50 characters.' using errcode = '23514'; end if;
  select student_number into old_value from public.profiles where id = target_user and role = 'student' for update;
  if not found then raise exception 'Student profile not found.' using errcode = '22023'; end if;
  update public.profiles set student_number = normalized where id = target_user;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'student_id_changed', 'profile', target_user,
    jsonb_build_object('old_student_id', old_value, 'new_student_id', normalized));
end;
$$;
revoke all on function public.admin_set_student_number(uuid, text) from public;
grant execute on function public.admin_set_student_number(uuid, text) to authenticated;

