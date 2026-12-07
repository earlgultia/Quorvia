-- Step 40: enable complete account deletion through the delete-account Edge Function.
-- User-owned rows that reference profiles with RESTRICT are changed to CASCADE.
-- Audit log actors and gradebook editors remain SET NULL so those audit snapshots survive.

do $$
declare
  fk record;
  fk_column text;
begin
  for fk in
    select c.conrelid, c.conname,
      (select a.attname from unnest(c.conkey) with ordinality as k(attnum, position)
       join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
       order by k.position limit 1) as column_name
    from pg_constraint c
    where c.contype = 'f'
      and c.confrelid = 'public.profiles'::regclass
      and c.confdeltype = 'r'
  loop
    fk_column := fk.column_name;
    execute format('alter table %s drop constraint %I', fk.conrelid::regclass, fk.conname);
    execute format(
      'alter table %s add constraint %I foreign key (%I) references public.profiles(id) on delete cascade',
      fk.conrelid::regclass, fk.conname, fk_column
    );
  end loop;
end;
$$;
