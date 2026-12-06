-- Quorvia Phase 1, step 3: academic structure and classroom membership.
create table if not exists public.academic_years (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  starts_on date not null, ends_on date not null, is_current boolean not null default false,
  created_at timestamptz not null default now(), check (ends_on > starts_on)
);
create unique index if not exists one_current_academic_year on public.academic_years(is_current) where is_current;

create table if not exists public.semesters (
  id uuid primary key default gen_random_uuid(), academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  name text not null, starts_on date not null, ends_on date not null, created_at timestamptz not null default now(),
  unique (academic_year_id, name), check (ends_on > starts_on)
);
create table if not exists public.grading_periods (
  id uuid primary key default gen_random_uuid(), semester_id uuid not null references public.semesters(id) on delete cascade,
  name text not null, sequence integer not null check (sequence > 0), starts_on date not null, ends_on date not null,
  created_at timestamptz not null default now(), unique (semester_id, name), unique (semester_id, sequence), check (ends_on > starts_on)
);
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(), name text not null unique, code text unique, description text,
  created_at timestamptz not null default now()
);
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(), teacher_id uuid not null references public.profiles(id) on delete restrict,
  subject_id uuid references public.subjects(id) on delete set null,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  semester_id uuid references public.semesters(id) on delete set null,
  name text not null, section text, room text, grade_level text, description text,
  enrollment_code text not null unique default upper(encode(extensions.gen_random_bytes(4), 'hex')),
  enrollment_requires_approval boolean not null default false, is_active boolean not null default true,
  archived_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (semester_id is null or academic_year_id is not null)
);
create index if not exists classes_teacher_id_idx on public.classes(teacher_id);
create index if not exists classes_academic_year_id_idx on public.classes(academic_year_id);
drop trigger if exists classes_set_updated_at on public.classes;
create trigger classes_set_updated_at before update on public.classes for each row execute function public.set_updated_at();

create table if not exists public.class_enrollments (
  id uuid primary key default gen_random_uuid(), class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'enrolled', 'rejected', 'removed')),
  requested_at timestamptz not null default now(), enrolled_at timestamptz, unique (class_id, student_id)
);
create index if not exists class_enrollments_student_id_idx on public.class_enrollments(student_id);
create index if not exists class_enrollments_class_status_idx on public.class_enrollments(class_id, status);

