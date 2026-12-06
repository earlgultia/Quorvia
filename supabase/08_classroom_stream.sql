-- Step 8: classroom topics, stream posts, and comments.
create table if not exists public.class_topics (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  position integer not null default 0,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (class_id, name)
);
create index if not exists class_topics_class_position_idx on public.class_topics(class_id, position, created_at);

create table if not exists public.class_posts (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  topic_id uuid references public.class_topics(id) on delete set null,
  author_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (length(trim(title)) between 1 and 180),
  content text not null default '' check (length(content) <= 20000),
  post_type text not null default 'announcement' check (post_type in ('announcement', 'reminder')),
  is_pinned boolean not null default false,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists class_posts_class_published_idx on public.class_posts(class_id, published_at desc);
create index if not exists class_posts_topic_idx on public.class_posts(topic_id);
drop trigger if exists class_posts_set_updated_at on public.class_posts;
create trigger class_posts_set_updated_at before update on public.class_posts for each row execute function public.set_updated_at();

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.class_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete restrict,
  content text not null check (length(trim(content)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists post_comments_post_created_idx on public.post_comments(post_id, created_at);
drop trigger if exists post_comments_set_updated_at on public.post_comments;
create trigger post_comments_set_updated_at before update on public.post_comments for each row execute function public.set_updated_at();

alter table public.class_topics enable row level security;
alter table public.class_posts enable row level security;
alter table public.post_comments enable row level security;

drop policy if exists "Class members read topics" on public.class_topics;
create policy "Class members read topics" on public.class_topics for select to authenticated using (
  public.is_active_admin() or public.is_active_teacher_of(class_id) or public.is_enrolled_student(class_id)
);
drop policy if exists "Teachers manage topics" on public.class_topics;
create policy "Teachers manage topics" on public.class_topics for all to authenticated using (
  public.is_active_admin() or public.is_active_teacher_of(class_id)
) with check (
  (public.is_active_admin() or public.is_active_teacher_of(class_id)) and created_by = (select auth.uid())
);

drop policy if exists "Members read published posts" on public.class_posts;
create policy "Members read published posts" on public.class_posts for select to authenticated using (
  (public.is_active_admin() or public.is_active_teacher_of(class_id) or public.is_enrolled_student(class_id))
  and (published_at <= now() or author_id = (select auth.uid()) or public.is_active_admin())
);
drop policy if exists "Teachers create posts" on public.class_posts;
create policy "Teachers create posts" on public.class_posts for insert to authenticated with check (
  author_id = (select auth.uid()) and (public.is_active_admin() or public.is_active_teacher_of(class_id))
);
drop policy if exists "Teachers update posts" on public.class_posts;
create policy "Teachers update posts" on public.class_posts for update to authenticated using (
  public.is_active_admin() or (author_id = (select auth.uid()) and public.is_active_teacher_of(class_id))
) with check (
  author_id = (select auth.uid()) and (public.is_active_admin() or public.is_active_teacher_of(class_id))
);
drop policy if exists "Teachers delete posts" on public.class_posts;
create policy "Teachers delete posts" on public.class_posts for delete to authenticated using (
  public.is_active_admin() or (author_id = (select auth.uid()) and public.is_active_teacher_of(class_id))
);

drop policy if exists "Members read comments on visible posts" on public.post_comments;
create policy "Members read comments on visible posts" on public.post_comments for select to authenticated using (
  exists (select 1 from public.class_posts p where p.id = post_id and p.published_at <= now()
    and (public.is_active_admin() or public.is_active_teacher_of(p.class_id) or public.is_enrolled_student(p.class_id)))
);
drop policy if exists "Members add comments" on public.post_comments;
create policy "Members add comments" on public.post_comments for insert to authenticated with check (
  author_id = (select auth.uid()) and exists (select 1 from public.class_posts p where p.id = post_id
    and p.published_at <= now() and (public.is_active_admin() or public.is_active_teacher_of(p.class_id) or public.is_enrolled_student(p.class_id)))
);
drop policy if exists "Authors or teachers update comments" on public.post_comments;
create policy "Authors or teachers update comments" on public.post_comments for update to authenticated using (
  author_id = (select auth.uid()) or public.is_active_admin() or exists (select 1 from public.class_posts p where p.id = post_id and public.is_active_teacher_of(p.class_id))
) with check (author_id = (select auth.uid()) or public.is_active_admin() or exists (select 1 from public.class_posts p where p.id = post_id and public.is_active_teacher_of(p.class_id)));
drop policy if exists "Authors or teachers delete comments" on public.post_comments;
create policy "Authors or teachers delete comments" on public.post_comments for delete to authenticated using (
  author_id = (select auth.uid()) or public.is_active_admin() or exists (select 1 from public.class_posts p where p.id = post_id and public.is_active_teacher_of(p.class_id))
);

-- Enable live stream refreshes when the standard Supabase Realtime publication exists.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'class_posts') then
      execute 'alter publication supabase_realtime add table public.class_posts';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'post_comments') then
      execute 'alter publication supabase_realtime add table public.post_comments';
    end if;
  end if;
end $$;

create or replace function public.validate_post_topic()
returns trigger language plpgsql set search_path = ''
as $$
declare topic_class uuid;
begin
  if new.topic_id is not null then
    select t.class_id into topic_class from public.class_topics t where t.id = new.topic_id;
    if topic_class is distinct from new.class_id then
      raise exception 'The selected topic must belong to this class.' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.author_id is distinct from old.author_id and not public.is_active_admin() then
    raise exception 'Post authors cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists class_posts_validate_topic on public.class_posts;
create trigger class_posts_validate_topic before insert or update of class_id, topic_id, author_id on public.class_posts
for each row execute function public.validate_post_topic();


-- Allow class participants to resolve basic names for classmates in their shared classes.
create or replace function public.can_view_classmate_profile(target_profile uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where (public.is_active_teacher_of(c.id) or public.is_enrolled_student(c.id))
      and (c.teacher_id = target_profile or exists (
        select 1 from public.class_enrollments e where e.class_id = c.id and e.student_id = target_profile and e.status = 'enrolled'
      ))
  )
$$;
revoke all on function public.can_view_classmate_profile(uuid) from public;
grant execute on function public.can_view_classmate_profile(uuid) to authenticated;
drop policy if exists "Class peers can read basic profiles" on public.profiles;
create policy "Class peers can read basic profiles" on public.profiles for select to authenticated using (
  id = (select auth.uid()) or public.is_active_admin() or public.can_view_classmate_profile(id)
);
