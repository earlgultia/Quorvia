-- Step 15: school-wide grading policy and configurable percentage bands.
create table if not exists public.school_grading_policies (
  id boolean primary key default true check (id),
  passing_percentage numeric(5,2) not null default 75 check (passing_percentage between 0 and 100),
  updated_at timestamptz not null default now()
);

create table if not exists public.school_grade_bands (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(trim(label)) between 1 and 30),
  minimum_percentage numeric(5,2) not null check (minimum_percentage between 0 and 100),
  description text not null default '' check (char_length(description) <= 160),
  position integer not null check (position > 0),
  unique (minimum_percentage),
  unique (position)
);

insert into public.school_grading_policies(id, passing_percentage)
values (true, 75)
on conflict (id) do nothing;

insert into public.school_grade_bands(label, minimum_percentage, description, position)
values
  ('A', 90, 'Excellent achievement', 1),
  ('B', 80, 'Very good achievement', 2),
  ('C', 75, 'Satisfactory achievement', 3),
  ('D', 60, 'Needs improvement', 4),
  ('F', 0, 'Does not meet the passing standard', 5)
on conflict (minimum_percentage) do nothing;

alter table public.school_grading_policies enable row level security;
alter table public.school_grade_bands enable row level security;

drop policy if exists "Signed-in users read school grading policy" on public.school_grading_policies;
create policy "Signed-in users read school grading policy" on public.school_grading_policies
  for select to authenticated using (true);
drop policy if exists "Signed-in users read school grade bands" on public.school_grade_bands;
create policy "Signed-in users read school grade bands" on public.school_grade_bands
  for select to authenticated using (true);

revoke insert, update, delete on public.school_grading_policies, public.school_grade_bands from anon, authenticated;
grant select on public.school_grading_policies, public.school_grade_bands to authenticated;

create or replace function public.save_school_grading_policy(p_passing_percentage numeric, p_bands jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare item jsonb; item_label text; item_min numeric; item_description text; item_position integer := 0; seen_labels text[] := '{}'; seen_minima numeric[] := '{}'; has_zero boolean := false;
begin
  if not public.is_active_admin() then raise exception 'Only an active super admin can manage school grading policies.' using errcode = '42501'; end if;
  if p_passing_percentage is null or p_passing_percentage < 0 or p_passing_percentage > 100 then
    raise exception 'Passing percentage must be between 0 and 100.' using errcode = '22023';
  end if;
  if p_bands is null or jsonb_typeof(p_bands) is distinct from 'array' then
    raise exception 'A grading scale must be a JSON array.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_bands) < 2 or jsonb_array_length(p_bands) > 12 then
    raise exception 'A grading scale must contain 2 to 12 bands.' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(p_bands) loop
    item_label := trim(coalesce(item ->> 'label', ''));
    item_description := coalesce(item ->> 'description', '');
    begin item_min := (item ->> 'minimum_percentage')::numeric; exception when others then raise exception 'Each grading band needs a valid minimum percentage.' using errcode = '22023'; end;
    if char_length(item_label) < 1 or char_length(item_label) > 30 then raise exception 'Band labels must be 1 to 30 characters.' using errcode = '22023'; end if;
    if char_length(item_description) > 160 then raise exception 'Band descriptions must be 160 characters or fewer.' using errcode = '22023'; end if;
    if item_min is null or item_min < 0 or item_min > 100 then raise exception 'Band percentages must be between 0 and 100.' using errcode = '22023'; end if;
    if lower(item_label) = any(seen_labels) then raise exception 'Band labels must be unique.' using errcode = '23505'; end if;
    if item_min = any(seen_minima) then raise exception 'Band percentages must be unique.' using errcode = '23505'; end if;
    seen_labels := array_append(seen_labels, lower(item_label));
    seen_minima := array_append(seen_minima, item_min);
    if item_min = 0 then has_zero := true; end if;
  end loop;
  if not has_zero then raise exception 'Keep a 0 percent band as the base of the grading scale.' using errcode = '22023'; end if;
  insert into public.school_grading_policies(id, passing_percentage, updated_at)
  values (true, p_passing_percentage, now())
  on conflict (id) do update set passing_percentage = excluded.passing_percentage, updated_at = now();
  delete from public.school_grade_bands;
  for item in select value from jsonb_array_elements(p_bands) loop
    item_position := item_position + 1;
    insert into public.school_grade_bands(label, minimum_percentage, description, position)
    values (trim(item ->> 'label'), (item ->> 'minimum_percentage')::numeric, coalesce(item ->> 'description',''), item_position);
  end loop;
  insert into public.audit_logs(actor_id, action, entity_type, details)
  values ((select auth.uid()), 'school_grading_policy_updated', 'school_grading_policy', jsonb_build_object('passing_percentage', p_passing_percentage, 'band_count', jsonb_array_length(p_bands)));
end;
$$;

revoke all on function public.save_school_grading_policy(numeric, jsonb) from public;
grant execute on function public.save_school_grading_policy(numeric, jsonb) to authenticated;
