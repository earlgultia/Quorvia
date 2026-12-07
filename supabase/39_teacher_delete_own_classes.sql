-- Step 39: teachers may permanently delete classes they own.
-- Dependent classwork, submissions, quiz attempts, attendance, enrollments,
-- published grade snapshots, and class notifications follow their FK cascades.

drop policy if exists "Teachers delete their own classes" on public.classes;
create policy "Teachers delete their own classes" on public.classes
  for delete to authenticated using (public.is_active_teacher_of(id));
