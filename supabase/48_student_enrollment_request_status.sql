-- Step 48: let students see their own pending and declined enrollment requests
-- without granting them access to class details before approval.

create or replace function public.get_my_class_enrollment_requests()
returns table(class_id uuid, class_name text, enrollment_status text, requested_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare caller uuid := (select auth.uid());
begin
  if caller is null or not exists (
    select 1 from public.profiles p
    where p.id = caller and p.role = 'student'::public.app_role and p.is_active
  ) then
    raise exception 'Only active students can view enrollment requests.' using errcode = '42501';
  end if;

  return query
    select c.id, c.name, e.status, e.requested_at
    from public.class_enrollments e
    join public.classes c on c.id = e.class_id
    where e.student_id = caller and e.status in ('pending', 'rejected')
    order by e.requested_at desc;
end;
$$;

revoke all on function public.get_my_class_enrollment_requests() from public, anon;
grant execute on function public.get_my_class_enrollment_requests() to authenticated;
