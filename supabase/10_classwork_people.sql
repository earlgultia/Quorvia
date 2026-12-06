-- Step 10: class people directory and private classwork materials. Requires steps 8 and 9.
create table if not exists public.class_materials (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  topic_id uuid references public.class_topics(id) on delete set null,
  uploader_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (length(trim(title)) between 1 and 180),
  description text not null default '' check (length(description) <= 5000),
  storage_path text,
  resource_url text,
  file_name text,
  mime_type text,
  size_bytes bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((storage_path is not null) <> (resource_url is not null)),
  check (resource_url is null or resource_url ~* '^https?://'),
  check ((storage_path is null and file_name is null and mime_type is null and size_bytes is null)
      or (storage_path is not null and file_name is not null and mime_type is not null and size_bytes between 1 and 26214400))
);
create index if not exists class_materials_class_created_idx on public.class_materials(class_id, created_at desc);
create index if not exists class_materials_topic_idx on public.class_materials(topic_id);
drop trigger if exists class_materials_set_updated_at on public.class_materials;
create trigger class_materials_set_updated_at before update on public.class_materials for each row execute function public.set_updated_at();

create or replace function public.validate_material_topic()
returns trigger language plpgsql set search_path = ''
as $$
declare topic_class uuid;
begin
  if new.topic_id is not null then
    select t.class_id into topic_class from public.class_topics t where t.id = new.topic_id;
    if topic_class is distinct from new.class_id then raise exception 'The selected topic must belong to this class.' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists class_materials_validate_topic on public.class_materials;
create trigger class_materials_validate_topic before insert or update of class_id, topic_id on public.class_materials for each row execute function public.validate_material_topic();

alter table public.class_materials enable row level security;
drop policy if exists "Members read class materials" on public.class_materials;
create policy "Members read class materials" on public.class_materials for select to authenticated using (
  public.is_active_admin() or public.is_active_teacher_of(class_id) or public.is_enrolled_student(class_id)
);
drop policy if exists "Teachers manage class materials" on public.class_materials;
create policy "Teachers manage class materials" on public.class_materials for all to authenticated using (
  public.is_active_admin() or public.is_active_teacher_of(class_id)
) with check (
  (public.is_active_admin() or public.is_active_teacher_of(class_id)) and uploader_id = (select auth.uid())
);

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('class-materials', 'class-materials', false, 26214400,
  array['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.class_id_from_storage_path(object_name text)
returns uuid language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(object_name, '/', 1)::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;
revoke all on function public.class_id_from_storage_path(text) from public;
grant execute on function public.class_id_from_storage_path(text) to authenticated;
drop trigger if exists class_materials_validate_storage_path on public.class_materials;
create or replace function public.validate_material_storage_path()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.storage_path is not null and public.class_id_from_storage_path(new.storage_path) is distinct from new.class_id then
    raise exception 'Uploaded files must be stored under their class folder.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger class_materials_validate_storage_path before insert or update of class_id, storage_path on public.class_materials
for each row execute function public.validate_material_storage_path();

drop policy if exists "Class members read material files" on storage.objects;
create policy "Class members read material files" on storage.objects for select to authenticated using (
  bucket_id = 'class-materials' and (
    public.is_active_admin() or public.is_active_teacher_of(public.class_id_from_storage_path(name))
    or public.is_enrolled_student(public.class_id_from_storage_path(name))
  )
);
drop policy if exists "Class teachers upload material files" on storage.objects;
create policy "Class teachers upload material files" on storage.objects for insert to authenticated with check (
  bucket_id = 'class-materials' and (
    public.is_active_admin() or public.is_active_teacher_of(public.class_id_from_storage_path(name))
  )
);
drop policy if exists "Class teachers update material files" on storage.objects;
create policy "Class teachers update material files" on storage.objects for update to authenticated using (
  bucket_id = 'class-materials' and (public.is_active_admin() or public.is_active_teacher_of(public.class_id_from_storage_path(name)))
) with check (
  bucket_id = 'class-materials' and (public.is_active_admin() or public.is_active_teacher_of(public.class_id_from_storage_path(name)))
);
drop policy if exists "Class teachers delete material files" on storage.objects;
create policy "Class teachers delete material files" on storage.objects for delete to authenticated using (
  bucket_id = 'class-materials' and (public.is_active_admin() or public.is_active_teacher_of(public.class_id_from_storage_path(name)))
);

create or replace function public.get_class_people(target_class uuid)
returns table(profile_id uuid, role public.app_role, first_name text, middle_name text, last_name text, student_number text, enrollment_status text, enrolled_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_active_admin() or public.is_active_teacher_of(target_class) or public.is_enrolled_student(target_class)) then
    raise exception 'You are not a member of this class.' using errcode = '42501';
  end if;
  return query
    select p.id, p.role, p.first_name, p.middle_name, p.last_name, p.student_number, 'teacher'::text, c.created_at
    from public.classes c join public.profiles p on p.id = c.teacher_id and p.is_active
    where c.id = target_class
    union all
    select p.id, p.role, p.first_name, p.middle_name, p.last_name, p.student_number, e.status, e.enrolled_at
    from public.class_enrollments e join public.profiles p on p.id = e.student_id and p.is_active
    where e.class_id = target_class and e.status in ('enrolled', 'pending')
      and (public.is_active_admin() or public.is_active_teacher_of(target_class) or e.status = 'enrolled')
    order by 2, 3, 5;
end;
$$;
revoke all on function public.get_class_people(uuid) from public;
grant execute on function public.get_class_people(uuid) to authenticated;


