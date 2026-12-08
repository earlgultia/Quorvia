-- Step 56: compact, private profile pictures with a database-enforced 15-day change limit.
-- Apply after step 2. Existing profile rows and avatars are preserved.

alter table public.profiles
  add column if not exists avatar_updated_at timestamptz;

update public.profiles
set avatar_updated_at = coalesce(updated_at, now())
where avatar_url is not null and avatar_updated_at is null;

create or replace function public.enforce_profile_picture_cooldown()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.avatar_url is distinct from old.avatar_url then
    if old.avatar_url is not null and (
      old.avatar_updated_at is null
      or clock_timestamp() < old.avatar_updated_at + interval '15 days'
    ) then
      raise exception 'Your profile picture can only be changed once every 15 days.'
        using errcode = 'P0001';
    end if;
    new.avatar_updated_at := clock_timestamp();
  else
    new.avatar_updated_at := old.avatar_updated_at;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_enforce_avatar_cooldown on public.profiles;
create trigger profiles_enforce_avatar_cooldown
before update of avatar_url on public.profiles
for each row execute function public.enforce_profile_picture_cooldown();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', false, 26214400, array['image/webp', 'image/jpeg'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Profile pictures are publicly readable" on storage.objects;
drop policy if exists "Users read their own profile picture" on storage.objects;
create policy "Users read their own profile picture"
on storage.objects for select to authenticated
using (bucket_id = 'profile-avatars' and (name = ((select auth.uid())::text || '/profile.webp') or name = ((select auth.uid())::text || '/profile.jpg')));

drop policy if exists "Users upload their own profile picture" on storage.objects;
create policy "Users upload their own profile picture"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'profile-avatars'
  and (name = ((select auth.uid())::text || '/profile.webp') or name = ((select auth.uid())::text || '/profile.jpg'))
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
      and (p.avatar_url is null or p.avatar_updated_at <= now() - interval '15 days')
  )
);

drop policy if exists "Users replace their own profile picture" on storage.objects;
create policy "Users replace their own profile picture"
on storage.objects for update to authenticated
using (
  bucket_id = 'profile-avatars'
  and (name = ((select auth.uid())::text || '/profile.webp') or name = ((select auth.uid())::text || '/profile.jpg'))
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
      and p.avatar_url is not null
      and p.avatar_updated_at <= now() - interval '15 days'
  )
)
with check (
  bucket_id = 'profile-avatars'
  and (name = ((select auth.uid())::text || '/profile.webp') or name = ((select auth.uid())::text || '/profile.jpg'))
);
