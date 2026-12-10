-- Step 77: read-only preflight for core and later teacher-pilot SQL features.
-- Run in Supabase SQL Editor after applying the numbered setup files.
-- This checks expected objects and version-specific function logic; it does not apply or modify SQL.

with checks(step, feature, is_ready) as (
  values
    ('09', 'Student ID requirement is enforced', exists (
      select 1 from pg_constraint
      where conrelid = to_regclass('public.profiles') and conname = 'profiles_students_require_student_number'
    )),
    ('09', 'Signup trigger requires a Student ID', coalesce(
      pg_get_functiondef(to_regprocedure('public.handle_new_user()')::oid) ilike '%student id is required%', false
    )),
    ('26', 'In-app notification table exists', to_regclass('public.user_notifications') is not null),
    ('36', 'Single active session table exists', to_regclass('public.active_user_sessions') is not null),
    ('36', 'Single active session claim RPC exists', to_regprocedure('public.claim_user_session(text)') is not null),
    ('37', 'Subjects are teacher-owned', exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'subjects' and column_name = 'teacher_id'
    )),
    ('41', 'Live proctor signaling table has row-level security', exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'quiz_proctor_signals' and c.relrowsecurity
    )),
    ('42', 'Assignment submission teacher alert trigger exists', exists (
      select 1 from pg_trigger where tgrelid = to_regclass('public.assignment_submissions')
        and tgname = 'assignment_submissions_notify_teacher' and not tgisinternal
    )),
    ('42', 'Assessment completion teacher alert trigger exists', exists (
      select 1 from pg_trigger where tgrelid = to_regclass('public.quiz_attempts')
        and tgname = 'quiz_attempts_notify_teacher' and not tgisinternal
    )),
    ('43', 'User notifications are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_notifications'
    )),
    ('47', 'Class enrollments are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'class_enrollments'
    )),
    ('56', 'Private profile-avatar bucket exists', exists (
      select 1 from storage.buckets where id = 'profile-avatars' and not public
    )),
    ('57', 'Profile-avatar storage accepts iOS JPEG uploads', exists (
      select 1 from storage.buckets
      where id = 'profile-avatars' and 'image/jpeg' = any(allowed_mime_types)
    )),
    ('58', 'Teacher published-grade report RPC', to_regprocedure('public.get_teacher_published_grade_report(uuid)') is not null),
    ('59', 'Private assignment-draft table', to_regclass('public.assignment_submission_drafts') is not null),
    ('60', 'Assignment-draft storage_path column', exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'assignment_submission_drafts' and column_name = 'storage_path'
    )),
    ('61', 'Assignment submission-window trigger function', to_regprocedure('public.guard_assignment_submission_window()') is not null),
    ('62', 'Assignment guard rejects unpublished work', coalesce(
      pg_get_functiondef(to_regprocedure('public.guard_assignment_submission_window()')::oid) ilike '%published_at is null%', false
    )),
    ('63', 'Student answer review includes released explanations', coalesce(
      pg_get_functiondef(to_regprocedure('public.get_student_quiz_attempt_review(uuid)')::oid) ilike '%explanation%', false
    )),
    ('64', 'Published assignment updates and reopens alert students', coalesce(
      pg_get_functiondef(to_regprocedure('public.create_class_content_notification()')::oid) ilike '%:updated:%'
      and pg_get_functiondef(to_regprocedure('public.create_class_content_notification()')::oid) ilike '%:reopened:%', false
    )),
    ('65', 'Scheduled assignment notification catch-up RPC', to_regprocedure('public.sync_due_assignment_notifications()') is not null),
    ('66/69', 'Attendance result alerts exclude later enrollments', coalesce(
      pg_get_functiondef(to_regprocedure('public.notify_students_attendance_results()')::oid) ilike '%enrolled_at <= new.starts_at%', false
    )),
    ('67', 'Scheduled assessment notification catch-up RPC', to_regprocedure('public.sync_due_assessment_notifications()') is not null),
    ('67', 'Scheduled assessments do not alert before opening', coalesce(
      pg_get_functiondef(to_regprocedure('public.create_class_content_notification()')::oid) ilike '%new.opens_at > now()%', false
    )),
    ('68', 'Assignments are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'assignments'
    )),
    ('68', 'Quizzes are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'quizzes'
    )),
    ('70', 'Teacher attendance-record read policy', exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = 'attendance_records' and policyname = 'Assigned teachers read class attendance records'
    )),
    ('70', 'Attendance records are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_records'
    )),
    ('71', 'Attendance check-in enforces enrollment-time cutoff', coalesce(
      pg_get_functiondef(to_regprocedure('public.check_in_attendance(uuid,text)')::oid) ilike '%enrolled_at <= session_row.starts_at%', false
    )),
    ('72', 'Class-member attendance-session read policy', exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = 'attendance_sessions' and policyname = 'Class members resolve attendance sessions'
    )),
    ('72', 'Attendance sessions are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_sessions'
    )),
    ('73', 'Teacher class-student removal RPC', to_regprocedure('public.teacher_remove_class_student(uuid)') is not null),
    ('74', 'Student enrollment-history RPC', to_regprocedure('public.get_my_class_enrollment_requests()') is not null),
    ('75', 'Student published-grade read policy', exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = 'class_published_grades' and policyname = 'students_read_own_enrolled_published_grades'
    )),
    ('76', 'Teacher published-grade read policy', exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = 'class_published_grades' and policyname = 'teachers_read_own_class_published_grades'
    )),
    ('78', 'Live class-session table has row-level security', exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'class_live_sessions' and c.relrowsecurity
    )),
    ('78', 'Live class start notification trigger exists', exists (
      select 1 from pg_trigger where tgrelid = to_regclass('public.class_live_sessions')
        and tgname = 'class_live_started_notify_students' and not tgisinternal
    )),
    ('78', 'Live class sessions are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'class_live_sessions'
    )),
    ('79', 'Persistent proctor-flag table has row-level security', exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'quiz_proctor_flags' and c.relrowsecurity
    )),
    ('79', 'Three-flag exam lock RPC exists', coalesce(
      pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%proctor_locked_at = now()%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%ends_at = ''infinity''%', false
    )),
    ('79', 'Teacher one-time exam-code RPC exists', to_regprocedure('public.issue_quiz_access_code(uuid,uuid)') is not null),
    ('79', 'Student exam-code redemption RPC verifies the target attempt', to_regprocedure('public.redeem_quiz_access_code(text,uuid)') is not null),
    ('79', 'Missed-exam request RPC exists', to_regprocedure('public.request_missed_exam(uuid,text)') is not null),
    ('79', 'Missed-exam requests have row-level security', exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'missed_exam_requests' and c.relrowsecurity
    )),
    ('79', 'Exam access-code table denies direct client access', exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'quiz_access_codes' and c.relrowsecurity
    ) and not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = 'quiz_access_codes'
    ) and not has_table_privilege('authenticated', 'public.quiz_access_codes', 'select')),
    ('79', 'Exam recovery tables are in Supabase Realtime publication', (
      select count(*) = 3 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename in ('quiz_attempts','quiz_proctor_flags','missed_exam_requests')
    )),
    ('80', 'Scheduled announcement notification RPC is secured', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.sync_due_class_post_notifications()')
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
    ))
)
select step, feature, case when is_ready then 'READY' else 'MISSING' end as status
from checks
order by step, feature;
