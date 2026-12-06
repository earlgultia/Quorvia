-- Step 1: shared database foundation.
create extension if not exists pgcrypto with schema extensions;
do $$ begin
  create type public.app_role as enum ('super_admin', 'teacher', 'student');
exception when duplicate_object then null;
end $$;
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;
