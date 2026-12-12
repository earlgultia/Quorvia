-- Step 90: expose only the next scheduled class-post release timestamp to an enrolled student.
-- Apply after steps 4 and 8. The RPC returns no announcement content.
begin;

create or replace function public.get_next_class_post_release(target_class uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  release_time timestamptz;
begin
  if caller is null or not exists (
    select 1 from public.profiles p
    where p.id = caller and p.role = 'student'::public.app_role and p.is_active
  ) or not public.is_enrolled_student(target_class) then
    raise exception 'An active enrolled student account is required.' using errcode = '42501';
  end if;

  select min(post.published_at) into release_time
  from public.class_posts post
  join public.classes c on c.id = post.class_id and c.is_active and c.archived_at is null
  join public.class_enrollments enrollment on enrollment.class_id = post.class_id
    and enrollment.student_id = caller
    and enrollment.status = 'enrolled'
    and enrollment.enrolled_at <= post.published_at
  where post.class_id = target_class
    and post.published_at > now();

  return release_time;
end;
$$;

revoke all on function public.get_next_class_post_release(uuid) from public, anon;
grant execute on function public.get_next_class_post_release(uuid) to authenticated;

commit;
