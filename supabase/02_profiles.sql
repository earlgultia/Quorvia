-- Step 2: user profiles linked to Supabase Auth.
create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 role public.app_role not null default 'student', first_name text not null default '', last_name text not null default '',
 student_number text unique, avatar_url text, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (student_number is null or length(trim(student_number)) > 0)
);
create index if not exists profiles_role_idx on public.profiles(role);
create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 insert into public.profiles (id, first_name, last_name)
 values (new.id, coalesce(new.raw_user_meta_data ->> 'first_name', ''), coalesce(new.raw_user_meta_data ->> 'last_name', ''))
 on conflict (id) do nothing;
 return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Security definer avoids recursive profile RLS checks inside admin policies.
create or replace function public.is_active_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'super_admin' and p.is_active) $$;
revoke all on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to authenticated;

alter table public.profiles enable row level security;
-- Client users can only edit these profile fields; role and is_active are trusted-admin managed.
revoke update on public.profiles from authenticated;
grant update (first_name, last_name, student_number, avatar_url) on public.profiles to authenticated;
create policy "Users read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "Admins read all profiles" on public.profiles for select to authenticated using (public.is_active_admin());
create policy "Users update own profile" on public.profiles for update to authenticated using (id = (select auth.uid()) and is_active) with check (id = (select auth.uid()) and is_active);
create policy "Admins manage profiles" on public.profiles for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin());
