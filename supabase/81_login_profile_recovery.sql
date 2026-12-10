-- Step 81: safely repair a missing profile during login.
-- The caller can only restore their own student or invited-teacher profile.
-- This never accepts a role or account ID from the client.

create or replace function public.ensure_own_login_profile()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  account auth.users%rowtype;
  account_role public.app_role;
  school_id text;
  first_value text;
  middle_value text;
  last_value text;
begin
  if caller is null then
    raise exception 'Sign in before restoring an account profile.' using errcode = '42501';
  end if;

  if exists (select 1 from public.profiles p where p.id = caller) then
    return true;
  end if;

  select * into account from auth.users u where u.id = caller;
  if not found then
    raise exception 'The signed-in account could not be found.' using errcode = '42501';
  end if;

  first_value := left(trim(coalesce(account.raw_user_meta_data ->> 'first_name', '')), 80);
  middle_value := left(trim(coalesce(account.raw_user_meta_data ->> 'middle_name', '')), 80);
  last_value := left(trim(coalesce(account.raw_user_meta_data ->> 'last_name', '')), 80);

  if account.invited_at is not null then
    -- Invitation status is managed by Supabase Auth, so it is safe to restore
    -- this missing role as teacher. Client-editable metadata never grants roles.
    account_role := 'teacher'::public.app_role;
    school_id := null;
  else
    account_role := 'student'::public.app_role;
    school_id := nullif(left(upper(trim(coalesce(account.raw_user_meta_data ->> 'student_number', ''))), 50), '');
    if school_id is null or first_value = '' or last_value = '' then
      raise exception 'Student profile details are missing. Ask the super admin to restore this account.' using errcode = '23514';
    end if;
  end if;

  insert into public.profiles (id, role, student_number, first_name, middle_name, last_name)
  values (caller, account_role, school_id, first_value, middle_value, last_value)
  on conflict (id) do nothing;

  if not exists (select 1 from public.profiles p where p.id = caller) then
    raise exception 'The account profile could not be restored.' using errcode = '23514';
  end if;
  return true;
end;
$$;

revoke all on function public.ensure_own_login_profile() from public, anon;
grant execute on function public.ensure_own_login_profile() to authenticated;

-- Return the signed-in user's profile through a narrowly scoped RPC. This also
-- avoids a false "no row" result from a stale or misapplied profiles SELECT policy.
create or replace function public.load_own_login_profile()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  profile_json jsonb;
begin
  if caller is null then
    raise exception 'Sign in before loading an account profile.' using errcode = '42501';
  end if;

  perform public.ensure_own_login_profile();
  select to_jsonb(p) into profile_json from public.profiles p where p.id = caller;
  if profile_json is null then
    raise exception 'The signed-in account profile could not be loaded.' using errcode = 'P0002';
  end if;
  return profile_json;
end;
$$;

revoke all on function public.load_own_login_profile() from public, anon;
grant execute on function public.load_own_login_profile() to authenticated;
