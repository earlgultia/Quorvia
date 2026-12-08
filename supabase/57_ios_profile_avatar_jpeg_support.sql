-- Step 57: allow JPEG fallback uploads from browsers that cannot encode WebP (including some iOS versions).
-- Apply after step 56. Safe to rerun.

update storage.buckets
set allowed_mime_types = array['image/webp', 'image/jpeg']
where id = 'profile-avatars';

drop policy if exists "Users read their own profile picture" on storage.objects;
create policy "Users read their own profile picture"
on storage.objects for select to authenticated
using (
  bucket_id = 'profile-avatars'
  and (
    name = ((select auth.uid())::text || '/profile.webp')
    or name = ((select auth.uid())::text || '/profile.jpg')
  )
);

drop policy if exists "Users upload their own profile picture" on storage.objects;
create policy "Users upload their own profile picture"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'profile-avatars'
  and (
    name = ((select auth.uid())::text || '/profile.webp')
    or name = ((select auth.uid())::text || '/profile.jpg')
  )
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
  and (
    name = ((select auth.uid())::text || '/profile.webp')
    or name = ((select auth.uid())::text || '/profile.jpg')
  )
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
      and p.avatar_url is not null
      and p.avatar_updated_at <= now() - interval '15 days'
  )
)
with check (
  bucket_id = 'profile-avatars'
  and (
    name = ((select auth.uid())::text || '/profile.webp')
    or name = ((select auth.uid())::text || '/profile.jpg')
  )
);
