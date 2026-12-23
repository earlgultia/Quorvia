-- Step 77: read-only preflight for core and later teacher-pilot SQL features.
-- Run in Supabase SQL Editor after applying the numbered setup files.
-- This checks expected objects and version-specific function logic through step 93; it does not apply or modify SQL.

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
    ('59', 'Assignment drafts enforce row-level security', exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'assignment_submission_drafts' and c.relrowsecurity
    )),
    ('59', 'Students can read only their own assignment drafts', exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'assignment_submission_drafts'
        and policyname = 'Students read own assignment drafts'
        and qual ilike '%student_id%'
        and qual ilike '%auth.uid()%'
    )),
    ('60', 'Assignment-draft storage_path column', exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'assignment_submission_drafts' and column_name = 'storage_path'
    )),
    ('60', 'Assignment-draft uploads enforce the 25 MB file limit', exists (
      select 1 from pg_constraint
      where conrelid = to_regclass('public.assignment_submission_drafts')
        and conname = 'assignment_drafts_file_metadata_check'
    )),
    ('60', 'Draft file reads require the matching enrolled student', coalesce(
      pg_get_functiondef(to_regprocedure('public.can_read_assignment_file(text)')::oid) ilike '%d.storage_path = path%'
      and pg_get_functiondef(to_regprocedure('public.can_read_assignment_file(text)')::oid) ilike '%d.student_id = (select auth.uid())%'
      and pg_get_functiondef(to_regprocedure('public.can_read_assignment_file(text)')::oid) ilike '%public.is_enrolled_student(a.class_id)%', false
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
    ('65', 'Assignment alerts respect enrollment at release time', coalesce(
      pg_get_functiondef(to_regprocedure('public.sync_due_assignment_notifications()')::oid) ilike '%e.enrolled_at <= greatest(a.assigned_at, a.published_at)%', false
    )),
    ('66/69', 'Attendance result alerts exclude later enrollments', coalesce(
      pg_get_functiondef(to_regprocedure('public.notify_students_attendance_results()')::oid) ilike '%enrolled_at <= new.starts_at%', false
    )),
    ('67', 'Scheduled assessment notification catch-up RPC', to_regprocedure('public.sync_due_assessment_notifications()') is not null),
    ('67', 'Scheduled assessments do not alert before opening', coalesce(
      pg_get_functiondef(to_regprocedure('public.create_class_content_notification()')::oid) ilike '%new.opens_at > now()%', false
    )),
    ('67', 'Assessment alerts respect enrollment at availability time', coalesce(
      pg_get_functiondef(to_regprocedure('public.sync_due_assessment_notifications()')::oid) ilike '%e.enrolled_at <= greatest(q.opens_at, q.published_at)%', false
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
    ('78', 'Live session visibility is limited to the assigned teacher and enrolled students', exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'class_live_sessions'
        and policyname = 'Class members can view live session state'
        and roles @> array['authenticated']::name[]
        and coalesce(qual, '') ilike '%is_active_teacher_of%'
        and coalesce(qual, '') ilike '%is_enrolled_student%'
    )),
    ('78', 'A class cannot have two active live rooms', exists (
      select 1 from pg_indexes
      where schemaname = 'public' and tablename = 'class_live_sessions'
        and indexname = 'one_active_live_session_per_class'
        and indexdef ilike '%unique%'
        and indexdef ilike '%where (ended_at is null)%'
    )),
    ('78', 'Authenticated class members can read but cannot mutate live-session rows', case
      when to_regclass('public.class_live_sessions') is null then false
      else has_table_privilege('authenticated', 'public.class_live_sessions', 'select')
        and not has_table_privilege('authenticated', 'public.class_live_sessions', 'insert')
        and not has_table_privilege('authenticated', 'public.class_live_sessions', 'update')
        and not has_table_privilege('authenticated', 'public.class_live_sessions', 'delete')
      end
    ),
    ('78', 'Live class start notification trigger exists', exists (
      select 1 from pg_trigger where tgrelid = to_regclass('public.class_live_sessions')
        and tgname = 'class_live_started_notify_students' and not tgisinternal
    )),
    ('78', 'Live class sessions are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'class_live_sessions'
    )),
    ('79', 'Proctor flags have RLS and clients cannot create or edit flag records', case
      when to_regclass('public.quiz_proctor_flags') is null then false
      else exists (
        select 1 from pg_class c where c.oid = to_regclass('public.quiz_proctor_flags') and c.relrowsecurity
      ) and has_table_privilege('authenticated', 'public.quiz_proctor_flags', 'select')
        and not has_table_privilege('authenticated', 'public.quiz_proctor_flags', 'insert')
        and not has_table_privilege('authenticated', 'public.quiz_proctor_flags', 'update')
        and not has_table_privilege('authenticated', 'public.quiz_proctor_flags', 'delete')
      end
    ),
    ('79', 'Proctor-flag reads are limited to the student and assigned class teacher', exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'quiz_proctor_flags'
        and policyname = 'Students and class teachers read proctor flags'
        and roles @> array['authenticated']::name[]
        and regexp_replace(coalesce(qual, ''), '[[:space:]]', '', 'g') ilike '%student_id=(selectauth.uid()%'
        and regexp_replace(coalesce(qual, ''), '[[:space:]]', '', 'g') ilike '%is_active_teacher_of(%class_id%)%'
    )),
    ('79', 'Proctor flag RPC is authenticated-only, checks attempt ownership, and locks at three', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
        and coalesce(pg_get_functiondef(p.oid) ilike '%a.student_id <> (select auth.uid())%'
          and pg_get_functiondef(p.oid) ilike '%public.is_enrolled_student(q.class_id)%'
          and pg_get_functiondef(p.oid) ilike '%total_flags >= 3%'
          and pg_get_functiondef(p.oid) ilike '%proctor_locked_at = now()%'
          and pg_get_functiondef(p.oid) ilike '%ends_at = ''infinity''%', false)
    )),
    ('79', 'Proctor flag RPC validates supported event types and suppresses rapid duplicate signals', coalesce(
      pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%target_code not in (%face_missing%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%multiple_faces%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%gaze_estimate%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%face_direction%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%tab_hidden%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%f.created_at > now() - interval ''20 seconds''%',
      false
    )),
    ('79', 'Teacher one-time exam-code RPC is authenticated-only and checks class ownership', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.issue_quiz_access_code(uuid,uuid)')
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
        and coalesce(pg_get_functiondef(p.oid) ilike '%public.is_active_teacher_of(q.class_id)%', false)
    )),
    ('79', 'Student exam-code redemption RPC verifies the target attempt', to_regprocedure('public.redeem_quiz_access_code(text,uuid)') is not null),
    ('79', 'Exam-code redemption is authenticated-only and consumes one valid code once', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.redeem_quiz_access_code(text,uuid)')
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
        and coalesce(pg_get_functiondef(p.oid) ilike '%length(normalized) <> 10%'
          and pg_get_functiondef(p.oid) ilike '%code_row.student_id <> caller%'
          and pg_get_functiondef(p.oid) ilike '%code_row.consumed_at is not null%'
          and pg_get_functiondef(p.oid) ilike '%code_row.expires_at <= now()%'
          and pg_get_functiondef(p.oid) ilike '%code_row.attempt_id is distinct from expected_attempt%'
          and pg_get_functiondef(p.oid) ilike '%set consumed_at = now()%', false)
    )),
    ('79', 'Teacher codes are stored as hashes and expire after thirty minutes', coalesce(
      pg_get_functiondef(to_regprocedure('public.issue_quiz_access_code(uuid,uuid)')::oid) ilike '%extensions.digest(code_value, ''sha256'')%'
      and pg_get_functiondef(to_regprocedure('public.issue_quiz_access_code(uuid,uuid)')::oid) ilike '%code_hash_value%'
      and pg_get_functiondef(to_regprocedure('public.issue_quiz_access_code(uuid,uuid)')::oid) ilike '%interval ''30 minutes''%',
      false
    )),
    ('79', 'Replacing an exam code consumes earlier valid codes for the same request or attempt', coalesce(
      pg_get_functiondef(to_regprocedure('public.issue_quiz_access_code(uuid,uuid)')::oid) ilike '%update public.quiz_access_codes set consumed_at = now()%'
      and pg_get_functiondef(to_regprocedure('public.issue_quiz_access_code(uuid,uuid)')::oid) ilike '%target_request_id is not null and request_id = target_request_id%'
      and pg_get_functiondef(to_regprocedure('public.issue_quiz_access_code(uuid,uuid)')::oid) ilike '%target_attempt_id is not null and attempt_id = target_attempt_id%',
      false
    )),
    ('79', 'Missed-exam request RPC requires an enrolled student with no prior attempt on a closed exam', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.request_missed_exam(uuid,text)')
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
        and coalesce(pg_get_functiondef(p.oid) ilike '%p.role = ''student''%'
          and pg_get_functiondef(p.oid) ilike '%public.is_enrolled_student(q.class_id)%'
          and pg_get_functiondef(p.oid) ilike '%q.activity_type <> ''exam''%'
          and pg_get_functiondef(p.oid) ilike '%q.closes_at > now()%'
          and pg_get_functiondef(p.oid) ilike '%a.quiz_id = q.id and a.student_id = caller%', false)
    )),
    ('79', 'Missed-exam review is authenticated-only and restricted to the assigned teacher on pending requests', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.review_missed_exam_request(uuid,boolean)')
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
        and coalesce(pg_get_functiondef(p.oid) ilike '%req.status <> ''pending''%'
          and pg_get_functiondef(p.oid) ilike '%public.is_active_teacher_of(req.class_id)%'
          and pg_get_functiondef(p.oid) ilike '%public.issue_quiz_access_code(req.id, null)%', false)
    )),
    ('79', 'Missed-exam request alert includes its request ID for teacher routing', exists (
      select 1 from pg_trigger
      where tgrelid = to_regclass('public.missed_exam_requests')
        and tgname = 'missed_exam_request_notify_teacher'
        and not tgisinternal
    ) and coalesce(
      pg_get_functiondef(to_regprocedure('public.notify_teacher_of_missed_exam_request()')::oid) ilike '%exam-request:%'
      and pg_get_functiondef(to_regprocedure('public.notify_teacher_of_missed_exam_request()')::oid) ilike '%new.id::text%', false
    )),
    ('79', 'Missed-exam requests have row-level security and are RPC-write-only', case
      when to_regclass('public.missed_exam_requests') is null then false
      else exists (
        select 1 from pg_class c where c.oid = to_regclass('public.missed_exam_requests') and c.relrowsecurity
      ) and has_table_privilege('authenticated', 'public.missed_exam_requests', 'select')
        and not has_table_privilege('authenticated', 'public.missed_exam_requests', 'insert')
        and not has_table_privilege('authenticated', 'public.missed_exam_requests', 'update')
        and not has_table_privilege('authenticated', 'public.missed_exam_requests', 'delete')
      end
    ),
    ('79', 'A student can have only one missed-exam request per exam', exists (
      select 1 from pg_constraint
      where conrelid = to_regclass('public.missed_exam_requests')
        and conname = 'missed_exam_requests_quiz_id_student_id_key'
        and contype = 'u'
        and pg_get_constraintdef(oid) ilike '%unique (quiz_id, student_id)%'
    )),
    ('79', 'Missed-exam request reads are limited to the requester and assigned teacher', exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'missed_exam_requests'
        and policyname = 'Student and assigned teacher read missed exam requests'
        and roles @> array['authenticated']::name[]
        and regexp_replace(coalesce(qual, ''), '[[:space:]]', '', 'g') ilike '%student_id=(selectauth.uid()%'
        and regexp_replace(coalesce(qual, ''), '[[:space:]]', '', 'g') ilike '%is_active_teacher_of(%class_id%)%'
    )),
    ('79', 'Exam access-code table denies direct client access', case
      when to_regclass('public.quiz_access_codes') is null then false
      else exists (
        select 1 from pg_class c where c.oid = to_regclass('public.quiz_access_codes') and c.relrowsecurity
      ) and not exists (
        select 1 from pg_policies where schemaname = 'public' and tablename = 'quiz_access_codes'
      ) and not has_table_privilege('authenticated', 'public.quiz_access_codes', 'select')
      end
    ),
    ('79', 'Exam access codes are stored only as unique hashes', exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'quiz_access_codes'
        and column_name = 'code_hash' and data_type = 'bytea'
    ) and not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'quiz_access_codes' and column_name = 'code'
    ) and exists (
      select 1 from pg_constraint
      where conrelid = to_regclass('public.quiz_access_codes')
        and conname = 'quiz_access_codes_code_hash_key' and contype = 'u'
    )),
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
    )),
    ('80', 'Class post notification trigger exists', exists (
      select 1 from pg_trigger
      where tgrelid = to_regclass('public.class_posts')
        and tgname = 'class_posts_notify_students'
        and not tgisinternal
    )),
    ('80', 'Class post trigger suppresses alerts before scheduled release', coalesce(
      pg_get_functiondef(to_regprocedure('public.create_class_content_notification()')::oid) ilike '%new.published_at > now()%'
      and pg_get_functiondef(to_regprocedure('public.create_class_content_notification()')::oid) ilike '%tg_table_name = ''class_posts''%', false
    )),
    ('80', 'Scheduled announcement notification RPC checks active student access', coalesce(
      pg_get_functiondef(to_regprocedure('public.sync_due_class_post_notifications()')::oid) ilike '%p.role = ''student''%'
      and pg_get_functiondef(to_regprocedure('public.sync_due_class_post_notifications()')::oid) ilike '%e.status = ''enrolled''%'
      and pg_get_functiondef(to_regprocedure('public.sync_due_class_post_notifications()')::oid) ilike '%c.is_active%'
      and pg_get_functiondef(to_regprocedure('public.sync_due_class_post_notifications()')::oid) ilike '%e.enrolled_at <= p.published_at%'
      and pg_get_functiondef(to_regprocedure('public.sync_due_class_post_notifications()')::oid) ilike '%p.published_at <= now()%'
      and pg_get_functiondef(to_regprocedure('public.sync_due_class_post_notifications()')::oid) ilike '%on conflict (recipient_id, event_key) do nothing%', false
    )),
    ('81', 'Login profile repair RPC only recreates the caller from trusted Auth invitation state', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.ensure_own_login_profile()')
        and p.pronargs = 0
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
        and coalesce(pg_get_functiondef(p.oid) ilike '%where p.id = caller%'
          and pg_get_functiondef(p.oid) ilike '%where u.id = caller%'
          and pg_get_functiondef(p.oid) ilike '%account.invited_at is not null%'
          and pg_get_functiondef(p.oid) ilike '%values (caller, account_role%', false)
    )),
    ('81', 'Login profile recovery RPC returns only the caller profile after repair', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.load_own_login_profile()')
        and p.pronargs = 0
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
        and coalesce(pg_get_functiondef(p.oid) ilike '%public.ensure_own_login_profile()%'
          and pg_get_functiondef(p.oid) ilike '%where p.id = caller%', false)
    )),
    ('81', 'Student profile recovery requires Student ID and name metadata without trusting a client role', exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.ensure_own_login_profile()')
        and coalesce(pg_get_functiondef(p.oid) ilike '%account_role := ''student''::public.app_role%'
          and pg_get_functiondef(p.oid) ilike '%account.raw_user_meta_data ->> ''student_number''%'
          and pg_get_functiondef(p.oid) ilike '%if school_id is null or first_value = '''' or last_value = ''''%'
          and pg_get_functiondef(p.oid) not ilike '%raw_user_meta_data ->> ''role''%', false)
    )),
    ('82', 'Live proctor signaling read policy permits both call participants', exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'quiz_proctor_signals'
        and policyname = 'Quiz participants read live proctor signals'
        and qual ilike '%q.author_id%'
    )),
    ('82', 'Live proctor signaling delete policy permits both call participants', exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'quiz_proctor_signals'
        and policyname = 'Quiz participants clear live proctor signals'
        and qual ilike '%q.author_id%'
    )),
    ('82', 'Live proctor signaling insert policy is present', exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'quiz_proctor_signals'
        and policyname = 'Quiz participants send live proctor signals'
        and with_check ilike '%recipient_id%'
    )),
    ('83', 'Unlocked assessment keeps cumulative flags and relocks on the next flag', coalesce(
      pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%a.proctor_flag_count < 3%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%proctor_locked_at = now()%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%total_flags := a.proctor_flag_count + 1%', false
    )),
    ('83', 'Repeated lock alerts include the attempt ID and cumulative flag count', coalesce(
      pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%assessment-lock:%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%a.id::text%'
      and pg_get_functiondef(to_regprocedure('public.record_quiz_proctor_flag(uuid,text,text)')::oid) ilike '%total_flags::text%', false
    )),
    ('84', 'Closed quiz attempts clear transient proctor signals', exists (
      select 1 from pg_trigger
      where tgrelid = to_regclass('public.quiz_attempts')
        and tgname = 'quiz_attempts_clear_closed_proctor_signals'
        and not tgisinternal
    ) and exists (
      select 1 from pg_proc p
      where p.oid = to_regprocedure('public.clear_quiz_proctor_signals_when_attempt_closes()')
        and p.prosecdef
    )),
    ('85', 'Proctor event table rejects legacy SDP and ICE messages', exists (
      select 1 from pg_constraint
      where conrelid = to_regclass('public.quiz_proctor_signals')
        and conname = 'quiz_proctor_signals_kind_check'
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%event%'
        and pg_get_constraintdef(oid) ilike '%end%'
        and pg_get_constraintdef(oid) not ilike '%offer%'
        and pg_get_constraintdef(oid) not ilike '%answer%'
        and pg_get_constraintdef(oid) not ilike '%ice%'
    )),
    ('85', 'Proctor event payloads are JSON objects capped at 2 KB', exists (
      select 1 from pg_constraint
      where conrelid = to_regclass('public.quiz_proctor_signals')
        and conname = 'quiz_proctor_signals_payload_size_check'
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%jsonb_typeof%'
        and pg_get_constraintdef(oid) ilike '%2048%'
    )),
    ('86', 'Reviewed enrollment requests clear the assigned teacher alert', exists (
      select 1 from pg_trigger
      where tgrelid = to_regclass('public.class_enrollments')
        and tgname = 'class_enrollment_resolve_teacher_alert'
        and not tgisinternal
    ) and coalesce(
      pg_get_functiondef(to_regprocedure('public.resolve_teacher_enrollment_request_alert()')::oid) ilike '%old.status <> ''pending''%'
      and pg_get_functiondef(to_regprocedure('public.resolve_teacher_enrollment_request_alert()')::oid) ilike '%new.status not in (''enrolled'', ''rejected'', ''removed'')%'
      and pg_get_functiondef(to_regprocedure('public.resolve_teacher_enrollment_request_alert()')::oid) ilike '%enrollment-request:%'
      and pg_get_functiondef(to_regprocedure('public.resolve_teacher_enrollment_request_alert()')::oid) ilike '%read_at = coalesce%', false
    )),
    ('87', 'Resolved missed-exam requests clear the assigned teacher alert', exists (
      select 1 from pg_trigger
      where tgrelid = to_regclass('public.missed_exam_requests')
        and tgname = 'missed_exam_resolve_teacher_alert'
        and not tgisinternal
    ) and coalesce(
      pg_get_functiondef(to_regprocedure('public.resolve_teacher_missed_exam_request_alert()')::oid) ilike '%new.status not in (''code_issued'', ''declined'', ''completed'')%'
      and pg_get_functiondef(to_regprocedure('public.resolve_teacher_missed_exam_request_alert()')::oid) ilike '%exam-request:%'
      and pg_get_functiondef(to_regprocedure('public.resolve_teacher_missed_exam_request_alert()')::oid) ilike '%read_at = coalesce%', false
    )),
    ('88', 'Class details are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'classes'
    )),
    ('89', 'Subject details are in Supabase Realtime publication', exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'subjects'
    )),
    ('90', 'Enrolled students can securely check the next scheduled post release', coalesce(
      pg_get_functiondef(to_regprocedure('public.get_next_class_post_release(uuid)')::oid) ilike '%public.is_enrolled_student(target_class)%'
      and pg_get_functiondef(to_regprocedure('public.get_next_class_post_release(uuid)')::oid) ilike '%min(post.published_at)%'
      and pg_get_functiondef(to_regprocedure('public.get_next_class_post_release(uuid)')::oid) ilike '%post.published_at > now()%'
      and pg_get_functiondef(to_regprocedure('public.get_next_class_post_release(uuid)')::oid) ilike '%p.role = ''student''%'
      and (select prosecdef from pg_proc where oid = to_regprocedure('public.get_next_class_post_release(uuid)')),
      false
    )),
    ('91', 'Class codes require the role-scoped RPC', case
      when to_regclass('public.classes') is null or to_regprocedure('public.get_my_class_enrollment_codes(uuid[])') is null then false
      else not has_column_privilege('authenticated', 'public.classes', 'enrollment_code', 'select')
        and exists (
          select 1 from pg_proc p
          where p.oid = to_regprocedure('public.get_my_class_enrollment_codes(uuid[])')
            and p.prosecdef
            and has_function_privilege('authenticated', p.oid, 'execute')
            and not has_function_privilege('anon', p.oid, 'execute')
            and pg_get_functiondef(p.oid) ilike '%c.teacher_id = caller%'
            and pg_get_functiondef(p.oid) ilike '%p.role = ''super_admin''::public.app_role%'
        )
      end
    ),
    ('92', 'Class-code guesses are rate-limited privately', case
      when to_regclass('public.class_code_join_limits') is null or to_regprocedure('public.join_class_with_code(text)') is null then false
      else exists (
        select 1 from pg_class c where c.oid = to_regclass('public.class_code_join_limits') and c.relrowsecurity
      )
      and not has_table_privilege('authenticated', 'public.class_code_join_limits', 'select')
      and not has_table_privilege('anon', 'public.class_code_join_limits', 'select')
      and pg_get_functiondef(to_regprocedure('public.join_class_with_code(text)')::oid) ilike '%public.class_code_join_limits%'
      and pg_get_functiondef(to_regprocedure('public.join_class_with_code(text)')::oid) ilike '%failed_attempts%'
      and pg_get_functiondef(to_regprocedure('public.join_class_with_code(text)')::oid) ilike '%rate_limited%'
      end
    ),
    ('92', 'Class-code throttle stores one counter row per student', exists (
      select 1 from pg_constraint
      where conrelid = to_regclass('public.class_code_join_limits')
        and conname = 'class_code_join_limits_pkey'
        and contype = 'p'
        and pg_get_constraintdef(oid) ilike '%primary key (student_id)%'
    )),
    ('92', 'Class-code cooldown starts after eight failures and lasts fifteen minutes', case
      when to_regprocedure('public.join_class_with_code(text)') is null or to_regclass('public.class_code_join_limits') is null then false
      else regexp_replace(pg_get_functiondef(to_regprocedure('public.join_class_with_code(text)')::oid), '[[:space:]]', '', 'g') ilike '%next_failures>=8%'
        and regexp_replace(pg_get_functiondef(to_regprocedure('public.join_class_with_code(text)')::oid), '[[:space:]]', '', 'g') ilike '%interval''15minutes''%'
        and regexp_replace(pg_get_functiondef(to_regprocedure('public.join_class_with_code(text)')::oid), '[[:space:]]', '', 'g') ilike '%blocked_until>request_time%'
        and exists (
          select 1 from pg_constraint
          where conrelid = to_regclass('public.class_code_join_limits')
            and conname = 'class_code_join_limits_failed_attempts_check'
            and (
              regexp_replace(pg_get_constraintdef(oid), '[[:space:]()]', '', 'g') ilike '%failed_attemptsbetween0and8%'
              or (
                regexp_replace(pg_get_constraintdef(oid), '[[:space:]()]', '', 'g') ilike '%failed_attempts>=0%'
                and regexp_replace(pg_get_constraintdef(oid), '[[:space:]()]', '', 'g') ilike '%failed_attempts<=8%'
              )
            )
        )
      end
    ),
    ('93', 'Gradebook excludes work closed before enrollment', coalesce(
      pg_get_functiondef(to_regprocedure('public.compute_class_gradebook(uuid,uuid)')::oid) ilike '%a.due_at >= r.enrolled_at%'
      and pg_get_functiondef(to_regprocedure('public.compute_class_gradebook(uuid,uuid)')::oid) ilike '%c.closes_at >= r.enrolled_at%',
      false
    )),
    ('93', 'Internal grade calculation cannot be called by client roles', case
      when to_regprocedure('public.compute_class_gradebook(uuid,uuid)') is null then false
      else not has_function_privilege('anon', to_regprocedure('public.compute_class_gradebook(uuid,uuid)'), 'execute')
        and not has_function_privilege('authenticated', to_regprocedure('public.compute_class_gradebook(uuid,uuid)'), 'execute')
      end
    ),
    ('93', 'Gradebook RPCs remain authenticated-only SECURITY DEFINER functions', (
      select count(*) = 4
      from pg_proc p
      where p.oid in (
        to_regprocedure('public.save_class_gradebook_weights(uuid,numeric,numeric)'),
        to_regprocedure('public.get_class_gradebook(uuid,uuid)'),
        to_regprocedure('public.publish_class_gradebook(uuid,uuid)'),
        to_regprocedure('public.get_student_published_grade(uuid,uuid)')
      )
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('anon', p.oid, 'execute')
    )),
    ('93', 'Gradebook writes and teacher views require the assigned teacher or an active administrator', case
      when to_regprocedure('public.save_class_gradebook_weights(uuid,numeric,numeric)') is null
        or to_regprocedure('public.get_class_gradebook(uuid,uuid)') is null
        or to_regprocedure('public.publish_class_gradebook(uuid,uuid)') is null then false
      else pg_get_functiondef(to_regprocedure('public.save_class_gradebook_weights(uuid,numeric,numeric)')::oid) ilike '%is_active_admin()%'
        and pg_get_functiondef(to_regprocedure('public.save_class_gradebook_weights(uuid,numeric,numeric)')::oid) ilike '%is_active_teacher_of(target_class)%'
        and pg_get_functiondef(to_regprocedure('public.get_class_gradebook(uuid,uuid)')::oid) ilike '%is_active_admin()%'
        and pg_get_functiondef(to_regprocedure('public.get_class_gradebook(uuid,uuid)')::oid) ilike '%is_active_teacher_of(target_class)%'
        and pg_get_functiondef(to_regprocedure('public.publish_class_gradebook(uuid,uuid)')::oid) ilike '%is_active_admin()%'
        and pg_get_functiondef(to_regprocedure('public.publish_class_gradebook(uuid,uuid)')::oid) ilike '%is_active_teacher_of(target_class)%'
      end
    ),
    ('93', 'Student grade view is limited to the enrolled caller and their own published row', case
      when to_regprocedure('public.get_student_published_grade(uuid,uuid)') is null then false
      else pg_get_functiondef(to_regprocedure('public.get_student_published_grade(uuid,uuid)')::oid) ilike '%is_enrolled_student(target_class)%'
        and pg_get_functiondef(to_regprocedure('public.get_student_published_grade(uuid,uuid)')::oid) ilike '%g.student_id =%auth.uid()%'
      end
    )
)
select step, feature, case when is_ready then 'READY' else 'MISSING' end as status
from checks
order by step, feature;
