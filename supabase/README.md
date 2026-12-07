# Quorvia Supabase SQL setup

Open Supabase Dashboard → SQL Editor. Run one SQL file per query, in order, on a development project first.

1. `01_foundation.sql` — UUID support, roles, and timestamp helper.
2. `02_profiles.sql` — Auth-linked profiles, signup trigger, and profile policies.
3. `03_academics_and_classes.sql` — academic structure, classes, and enrollments.
4. `04_foundation_rls.sql` — initial academic and classroom access policies.
5. `05_enrollment_functions.sql` — code-based joining and enrollment-code regeneration.
6. `06_admin_controls.sql` — audited account/class actions, enrollment hardening, and date checks.
7. `07_class_admin.sql` — audited super-admin class editing and teacher reassignment.
8. `08_classroom_stream.sql` — topics, announcements, reminders, comments, RLS, and Realtime.
9. `09_student_identity.sql` — required Student ID and names for new student accounts, optional middle name, and admin Student ID updates.
10. `10_classwork_people.sql` — People roster RPC, private class-material bucket, storage policies, and material metadata table.
11. `11_assignments.sql` — assignments, private student submission uploads, due-date/late-work enforcement, and grade-return RPC.
12. `12_quizzes.sql` — class question bank, timed multiple-choice quizzes, private answer keys, attempt limits, and server-side scoring.
13. `13_written_quiz_responses.sql` — short-answer questions, private student responses, manual scoring and feedback, and combined quiz/exam grading.
14. `14_exam_autosave.sql` — server-side per-question autosave, answer restoration when resuming, and deterministic question shuffling per attempt.
15. `15_school_grading_policy.sql` — school-wide passing percentage and configurable grade bands, readable by signed-in users and editable through an audited super-admin RPC.
16. `16_true_false_questions.sql` — true/false question authoring, validation, and secure server-side autosave/scoring for quiz and exam attempts.
17. `17_lock_published_assessments.sql` — locks published assessment settings and questions, requires at least one question before publishing, and prevents deleting assessments with student attempt history.
18. `18_finalize_expired_attempts.sql` — finalizes timed-out attempts from server-saved answers, keeps written responses available for teacher grading, and records timeout status.
19. `19_attendance_sessions.sql` — creates class attendance sessions with rotating 6-digit codes, enrolled-student check-in, rate limiting, attendance records, and teacher roster views. The app generates short-lived QR links from the current code.
20. `20_attendance_reports.sql` — provides assigned teachers and active administrators with historical present/absent reports for completed sessions, including date filters and CSV export data.
21. `21_class_gradebook.sql` — calculates weighted class grades from returned assignments and completed quizzes/exams, applies the school grading scale, and publishes private student grade snapshots.
22. `22_grading_period_gradebook.sql` — assigns classwork to a semester grading period and calculates, publishes, and displays grades separately by period while retaining an all-period view.
23. `23_admin_class_creation.sql` — lets active super admins create a class, assign an active teacher, and record the action in the audit log.
24. `24_student_academic_records.sql` — returns only the signed-in active student's published grade records across classes and grading periods.
25. `25_school_attendance_reports.sql` — returns school-wide present/absent records only to active super admins, with optional date filters.
26. `26_notifications.sql` — adds private in-app notifications for newly published class posts, assignments, quizzes/exams, and grade releases. Students see only their own alerts and can mark them read.
27. `27_attendance_period_summaries.sql` — adds permission-checked attendance aggregates for each grading period, for an assigned teacher's class or the whole school for super admins.
28. `28_lock_published_question_bank_entries.sql` — locks the source question content and answer key once it is used by a published assessment or one with attempt history, preserving live assessment integrity.
29. `29_attempt_question_deadline_guard.sql` — prevents resuming or retrieving an attempt's questions after its server-controlled deadline; expired responses are finalized by the normal class refresh flow.
30. `30_student_attendance_history.sql` — provides students with their own completed-session attendance history in each class, including absences only for sessions held after enrollment.
31. `31_student_attendance_summary.sql` — adds an active student's private all-class attendance totals and rate for the dashboard.
32. `32_save_quiz_drafts.sql` — atomically creates or updates an unpublished assessment and replaces its ordered question list after validating class access, grading period, topics, and question ownership.
33. `33_exact_match_written_autograding.sql` — optionally grades short answers against a private accepted response using case-insensitive exact matching; other written answers remain pending for teacher grading.
34. `34_multiple_select_questions.sql` — adds multiple-select question authoring, private answer keys, answer restoration, and server-side all-or-nothing scoring for quiz and exam attempts.
35. `35_numeric_response_questions.sql` — adds numeric-response questions with configurable tolerance, private accepted values, autosave, and server-side automatic scoring.
36. `36_single_active_login_session.sql` - Enforces one active device session per account, logs out replaced devices, and restricts their database access.
37. `37_teacher_owned_subjects_manual_gradebooks.sql` — gives teachers their own subjects and removes system-owner academic setup.
38. `38_student_leave_class.sql` — lets students leave and later rejoin a class.
39. `39_teacher_delete_own_classes.sql` — lets a teacher delete classes they own.
40. `40_account_deletion.sql` — applies cascading deletion rules used by the authenticated account-deletion function.

If earlier steps have already run, apply only the new later step. These files are setup SQL, not a migration runner; do not rerun completed steps unless repairing one.

## First super-admin account

Create an account through Create account after step 2. It must include a Student ID. After applying the steps, promote that account in SQL Editor as the project owner (replace the email):

    update public.profiles
    set role = 'super_admin'
    where id = (select id from auth.users where lower(email) = lower('admin@example.com'));

## Teacher invitations

Only active super admins can invite teachers. Run `09_student_identity.sql` in Supabase SQL Editor so the Auth trigger creates teacher profiles correctly. If an invite fails with “Database error saving new user,” safely rerun that idempotent SQL step, then deploy the Edge Function and set the app's exact browser origin:

    npx supabase login
    npx supabase link --project-ref kasrkqaqvooxohaqzrgz
    npx supabase secrets set APP_ORIGIN=https://quorviaweb.vercel.app
    npx supabase functions deploy invite-user

Supabase provides project URL, anon key, and service-role key inside the function runtime. Do not put the service-role key in `.env` or frontend code. For local use, set `APP_ORIGIN` to the local app origin. In Supabase Auth URL Configuration, allow `https://quorviaweb.vercel.app/reset-password` as a redirect URL. Invitation links open that page so the teacher can set a password before entering the workspace.

## Account deletion

Apply SQL step `40_account_deletion.sql`, then deploy the password-verified Edge Function from the project root:

    npx supabase functions deploy delete-account

The function uses the existing `APP_ORIGIN` secret and Supabase's function-runtime `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Never expose the service-role key to the browser. The last active Super Admin cannot delete their account; add another active Super Admin first.

