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
41. `41_quiz_live_proctoring.sql` — creates private, short-lived WebRTC signaling for student camera/microphone streams and teacher-visible proctoring flags. It stores no media recordings.
42. `42_teacher_submission_notifications.sql` — notifies each assigned teacher when an enrolled student submits or resubmits assignment work or completes a quiz/exam attempt.
43. `43_realtime_user_notifications.sql` — adds user notifications to Supabase Realtime so unread counts and alerts update immediately, while the app keeps periodic refresh as a fallback.
44. `44_lock_assignment_details_after_submission.sql` — lets teachers edit a published assignment until its first submission, then locks its details while still allowing archive/reopen.
45. `45_release_quiz_answer_reviews.sql` — lets teachers release completed quiz/exam answer reviews after all written grading is complete; students can only retrieve keys for their own attempts after release.
46. `46_quiz_answer_review_notifications.sql` — alerts active students enrolled in a class when the teacher releases answer reviews for a quiz or exam.
47. `47_enrollment_review_notifications.sql` — notifies students when a teacher approves or declines a class request and enables realtime enrollment updates for an open student class list.
48. `48_student_enrollment_request_status.sql` — lets students securely see their own pending and declined class requests before they have access to that class.
49. `49_resubmit_declined_class_request.sql` — allows a student to submit a declined request again using the class code and makes each review cycle generate a fresh notification.
50. `50_teacher_enrollment_request_notifications.sql` — sends the assigned teacher a notification for each new or resubmitted enrollment request; opening it goes to that class's People tab.
51. `51_assignment_return_notifications.sql` — notifies a student when an assignment grade or feedback is returned; the alert opens that exact submission in Classwork.
52. `52_attendance_session_notifications.sql` — notifies enrolled students when the teacher opens attendance; opening the alert goes to the class Attendance tab.
53. `53_class_material_notifications.sql` — notifies enrolled students when a teacher shares a file or link; opening the alert goes to and scrolls to that material in Classwork.
54. `54_realtime_class_materials.sql` — publishes class material changes so open Classwork tabs refresh when files or links are added or removed.
55. `55_realtime_gradebook_results.sql` — publishes assignment submissions and quiz attempts so open teacher Gradebooks refresh draft calculations when results change.
56. `56_profile_avatars.sql` — adds private avatar storage and enforces the 15-day profile-picture change limit.
57. `57_ios_profile_avatar_jpeg_support.sql` — allows JPEG avatar uploads for iOS browsers that cannot encode WebP; run after step 56.
58. `58_teacher_published_grade_reports.sql` — returns published grade snapshots only to the active teacher assigned to the requested class; run after step 22.
59. `59_private_assignment_drafts.sql` — stores a student's in-progress text/link response privately until assignment submission; run after step 11.
60. `60_private_assignment_file_drafts.sql` — lets students keep an uploaded file in their private assignment draft; run after steps 11 and 59.
61. `61_assignment_release_window.sql` — blocks assignment submissions and resubmissions until the scheduled availability time; drafts can still be prepared earlier.
62. `62_teacher_assignment_drafts.sql` — allows teachers to save unpublished assignment drafts, prevents students submitting them, and avoids early alerts for scheduled work.
63. `63_quiz_review_explanations.sql` — includes teacher-authored question explanations in student answer reviews only after the teacher releases review (run after step 45).
64. `64_assignment_change_notifications.sql` — alerts enrolled students when a published assignment changes or reopens; run after steps 26 and 62. Live refresh also needs step 43.
65. `65_scheduled_assignment_notifications.sql` — catches up student alerts after a scheduled assignment opens, without sending alerts before its release time (run after steps 11 and 26).
66. `66_attendance_result_notifications.sql` — sends each enrolled student a private present/absent alert when the teacher ends attendance (run after steps 19 and 26; realtime also needs step 43).
67. `67_scheduled_assessment_notifications.sql` — prevents early quiz/exam alerts and catches up the alert after the opening time when a student notification feed loads (run after steps 26, 64, and 65).

For quiz/exam live proctoring, apply SQL step 41 in Supabase before using the updated app. Students must allow camera and microphone access over HTTPS. The teacher opens **Watch live camera and mic** on an in-progress attempt. Video/audio are peer-to-peer and are not recorded. Face presence, multiple-face, and rough head/eye-direction checks run in the student's browser; their flags are estimates for teacher review, not proof of misconduct. Face analysis downloads the MediaPipe runtime and model from their public CDNs. Network/firewall restrictions may prevent a peer-to-peer connection; this setup does not include a TURN relay. A web page cannot block OS screenshots or photos taken by another device; the watermark is a deterrent and traceability aid only.

For student answer review, apply SQL step 45. In each published quiz or exam, the teacher can release answer reviews after at least one attempt is completed and all written responses are graded. Students can then review only their own attempts. Releasing answer review does not expose private written-response grading notes.

Apply SQL step 46 after step 45 and notification step 26 to send students an in-app assessment notification when answer review is released.

Apply SQL step 47 after steps 26, 37, and 43 so students receive enrollment decision alerts and their open class list updates as soon as a request is reviewed.

Apply SQL step 48 after steps 37 and 47 to display pending and declined class requests in the student's My Classes page. It returns only the signed-in student's requests.

Apply SQL step 49 after steps 38 and 47 so a student can retry joining a class after a teacher declines the first request.

Apply SQL step 50 after steps 37 and 47 to notify teachers when students request or retry enrollment.

Apply SQL step 51 after step 26 to notify students when assignment grades and feedback are returned.

Apply SQL step 52 after steps 19 and 26 to alert enrolled students when attendance check-in opens.

Apply SQL step 53 after steps 10 and 26 to notify students when their teacher shares a class material.

Apply SQL step 54 after step 43 to refresh open Classwork tabs when shared materials change.

Apply SQL step 55 after step 43 to refresh open teacher Gradebooks when assignment submissions or quiz attempts are graded or updated.

Apply SQL step 56 after step 2 to create the private profile-avatar bucket and enforce the 15-day profile-picture change limit. Each user can read only their own avatar. Users can upload images up to 25 MB; the app crops and compresses them to a 512 px WebP, with a JPEG fallback for browsers that cannot encode WebP. Redeploy `delete-account` after updating the app so account deletion also removes profile avatar files.

If step 56 was already applied, apply step 57 to allow the JPEG fallback used by iOS browsers that cannot encode WebP. New installs can also run step 57 after step 56 so the storage policies match the current uploader.

Apply step 58 after step 22 to add the teacher's published-grade report and CSV export. It returns only published overall class snapshots and checks the caller is the active teacher assigned to that class.

Apply step 59 after step 11 to let students privately save and resume text or link responses before submission. Draft rows are readable only by their student; teachers receive no access.

Apply step 60 after steps 11 and 59 to keep selected assignment files in the same private bucket until submission. The student can read their own draft file; teachers cannot read it until submission. Redeploy `delete-account` after step 60 so account cleanup also removes saved draft files.

Apply SQL step 67 after steps 26, 64, and 65 so scheduled quizzes and exams notify students only after they open. The notification feed runs the catch-up RPC; realtime delivery also requires step 43.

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

