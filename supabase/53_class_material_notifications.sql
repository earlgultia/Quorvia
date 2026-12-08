-- Step 53: notify enrolled students when their teacher shares a file or link.
-- Run after steps 10 and 26.

create or replace function public.notify_students_of_class_material()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify_class_students(
    new.class_id,
    'announcement',
    'New learning material: ' || new.title,
    'Your teacher shared a new learning material. Open Classwork to view it.',
    'material:' || new.id::text
  );
  return new;
end;
$$;
revoke all on function public.notify_students_of_class_material() from public, anon, authenticated;

drop trigger if exists class_material_notify_students on public.class_materials;
create trigger class_material_notify_students
  after insert on public.class_materials
  for each row execute function public.notify_students_of_class_material();
