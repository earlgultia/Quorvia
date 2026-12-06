-- Quorvia Phase 1, step 4: row-level security for academic and classroom data.
alter table public.academic_years enable row level security;
alter table public.semesters enable row level security;
alter table public.grading_periods enable row level security;
alter table public.subjects enable row level security;
alter table public.classes enable row level security;
alter table public.class_enrollments enable row level security;

create or replace function public.is_active_teacher_of(target_class uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.classes c join public.profiles p on p.id = c.teacher_id where c.id = target_class and c.teacher_id = (select auth.uid()) and p.role = 'teacher' and p.is_active) $$;
create or replace function public.is_enrolled_student(target_class uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.class_enrollments e join public.profiles p on p.id = e.student_id where e.class_id = target_class and e.student_id = (select auth.uid()) and e.status = 'enrolled' and p.role = 'student' and p.is_active) $$;
revoke all on function public.is_active_admin() from public;
revoke all on function public.is_active_teacher_of(uuid) from public;
revoke all on function public.is_enrolled_student(uuid) from public;
grant execute on function public.is_active_admin() to authenticated;
grant execute on function public.is_active_teacher_of(uuid) to authenticated;
grant execute on function public.is_enrolled_student(uuid) to authenticated;

create policy "Academic data readable by signed-in users" on public.academic_years for select to authenticated using (true);
create policy "Admins manage academic years" on public.academic_years for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Semesters readable by signed-in users" on public.semesters for select to authenticated using (true);
create policy "Admins manage semesters" on public.semesters for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Grading periods readable by signed-in users" on public.grading_periods for select to authenticated using (true);
create policy "Admins manage grading periods" on public.grading_periods for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Subjects readable by signed-in users" on public.subjects for select to authenticated using (true);
create policy "Admins manage subjects" on public.subjects for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin());

create policy "Users read their classes" on public.classes for select to authenticated using (
  public.is_active_admin() or public.is_active_teacher_of(id) or (is_active and archived_at is null and public.is_enrolled_student(id))
);
create policy "Teachers create their classes" on public.classes for insert to authenticated with check (
  teacher_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'teacher' and p.is_active)
);
create policy "Teachers update their classes" on public.classes for update to authenticated using (
  public.is_active_admin() or public.is_active_teacher_of(id)
) with check (public.is_active_admin() or public.is_active_teacher_of(id));
create policy "Admins delete classes" on public.classes for delete to authenticated using (public.is_active_admin());

create policy "Users read relevant enrollments" on public.class_enrollments for select to authenticated using (
  public.is_active_admin() or student_id = (select auth.uid()) or public.is_active_teacher_of(class_id)
);
create policy "Students request enrollment" on public.class_enrollments for insert to authenticated with check (
  student_id = (select auth.uid()) and (status = 'pending' or (status = 'enrolled' and exists (select 1 from public.classes c where c.id = class_id and not c.enrollment_requires_approval)))
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
  and exists (select 1 from public.classes c where c.id = class_id and c.is_active and c.archived_at is null)
);
create policy "Teachers and admins manage enrollments" on public.class_enrollments for all to authenticated using (
  public.is_active_admin() or public.is_active_teacher_of(class_id)
) with check (public.is_active_admin() or public.is_active_teacher_of(class_id));


