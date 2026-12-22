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
41. `41_quiz_live_proctoring.sql` — creates private, short-lived proctor event messages for teacher-visible exam warnings and live view status. Camera and microphone media use the authenticated LiveKit room; media is not recorded.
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
65. `65_scheduled_assignment_notifications.sql` — catches up student alerts after a scheduled assignment opens, without sending alerts before its release time or to students who enrolled afterward (run after steps 11 and 26).
66. `66_attendance_result_notifications.sql` — sends each enrolled student a private present/absent alert when the teacher ends attendance (run after steps 19 and 26; realtime also needs step 43).
67. `67_scheduled_assessment_notifications.sql` — prevents early quiz/exam alerts and catches up the alert after the opening time when a student notification feed loads (run after steps 26, 64, and 65).
68. `68_realtime_class_schedule.sql` — publishes assignments and quizzes to Realtime so open calendars refresh as class schedules change (run after steps 43 and 47).
69. `69_attendance_enrollment_cutoff.sql` — limits finalized attendance alerts to students enrolled when that session began (run after steps 19, 26, and 66).
70. `70_realtime_attendance_roster.sql` — lets an assigned teacher see check-ins for their own classes and refreshes the open roster immediately (run after step 19).
71. `71_attendance_enrollment_checkin_cutoff.sql` — requires students to have been enrolled when the session began before checking in (run after steps 19 and 37).
72. `72_realtime_attendance_sessions.sql` — refreshes the open Attendance tab immediately when a session starts or closes (run after steps 19, 37, and 70).
73. `73_teacher_remove_class_student.sql` — lets the assigned teacher remove a student from their class, records the action, and alerts the student (run after steps 6, 26, and 37).
74. `74_student_removed_class_status.sql` — shows students whether they left a class or were removed by their teacher, with rejoin guidance (run after steps 6, 48, and 73).
75. `75_realtime_student_published_grades.sql` — lets an enrolled student receive Realtime grade-publication updates for only their own grade rows (run after steps 21, 22, and 36).
76. `76_realtime_teacher_published_grades.sql` — lets assigned teachers receive Realtime grade-publication updates for their own classes (run after steps 21, 22, and 36).
77. `77_teacher_pilot_preflight.sql` — read-only check of key signup, session, teacher-owned class, proctoring, notification, avatar, reporting, attendance, grade, live-class, exam-recovery, scheduled-announcement, class-code security, join-code rate-limit, and enrollment-scoped gradebook SQL objects through step 93, including security policies, Realtime publication entries, and gradebook RPC execute grants. Run the current file in SQL Editor and review `MISSING` rows before testing matching features. It does not apply migrations, verify LiveKit secrets/deployment, or prove account/device behavior.
78. `78_live_class_rooms.sql` — creates teacher-started, class-scoped live video room state and notifies enrolled students when a teacher starts a live class.
79. `79_exam_access_and_proctor_lock.sql` — records proctor flags per attempt, locks rather than auto-submits at three flags, lets the assigned teacher issue a single-use continuation code, and adds student missed-exam requests with teacher-issued single-use exam codes.
80. `80_scheduled_class_post_notifications.sql` — delivers private student notifications when scheduled class announcements become available (run after steps 8 and 26).
81. `81_login_profile_recovery.sql` — restores only the signed-in user's missing student or invited-teacher profile from trusted account context, without permitting client-selected roles.
82. `82_fix_quiz_proctor_signaling.sql` — corrects participant RLS checks so teachers and students can receive each other's live quiz-proctor warning events (run after step 41).
83. `83_relock_after_first_flag.sql` — preserves the cumulative proctor flag count so a resumed assessment locks again on its next new flag, and sends the teacher a fresh notification for each lock (run after step 79).
84. `84_clear_closed_quiz_signals.sql` — purges event-message rows from previously closed attempts and deletes temporary proctor event rows when a future attempt leaves `in_progress` (run after steps 41 and 79).
85. `85_limit_quiz_proctor_events.sql` — removes legacy SDP/ICE handshake rows, restricts event types, and caps temporary JSON payloads at 2 KB (run after steps 41 and 84). If step 85 was already applied, rerun this updated file to add the payload-size constraint.
86. `86_resolve_enrollment_request_alerts.sql` - marks the assigned teacher's pending-request notification as read when the student's request is approved, declined, or canceled (run after steps 47 and 50).
87. `87_resolve_missed_exam_alerts.sql` - marks the assigned teacher's missed-exam request alert as read when a code is issued, the request is declined, or the student redeems the code (run after steps 47 and 79).
88. `88_realtime_class_details.sql` — publishes class changes so enrolled students see teacher edits to class names, sections, and rooms without refreshing (run after step 47).
89. 89_realtime_subject_details.sql — publishes subject updates so students see teacher-renamed subjects immediately in My Classes (run after step 88).
90. `90_next_scheduled_class_post_release.sql` — lets an enrolled student check only the next scheduled Stream post time so an open class can reveal it promptly without exposing its content (run after steps 4 and 8).
91. `91_secure_class_enrollment_codes.sql` — removes direct class-table reads of invitation codes and provides them only to the owning teacher or an active Super Admin through a scoped RPC (apply before deploying the matching class-list changes).
92. `92_rate_limit_class_code_guesses.sql` — throttles repeated invalid class-code guesses to eight per 15-minute window per student account, followed by a 15-minute cooldown; the counter table is private and the join flow gives students an actionable message.
93. `93_enrollment_scoped_gradebook.sql` — excludes assignments and assessments whose deadline passed before a student's enrollment, so newly joined students are not marked down for work they could not access. It keeps the grade calculation internal and explicitly limits the gradebook RPCs to authenticated callers. Safe to rerun to apply the access-grant correction (apply after step 22).

For quiz/exam live proctoring, apply SQL steps 41, 82, 84, and 85 in Supabase, and deploy the current `class-live-call` Edge Function. Students must allow camera and microphone access over HTTPS. The teacher opens **Watch live camera and mic** on an in-progress attempt. LiveKit Cloud carries the camera and audio; student tokens can publish camera/microphone only, and teacher tokens can subscribe without publishing. Live media is not recorded. Teachers click **Enable student audio** because browsers block autoplay with sound. Face presence, multiple-face, and rough head/eye-direction checks run in the student's browser; their flags are estimates for teacher review, not proof of misconduct. Face analysis downloads the MediaPipe runtime and model from their public CDNs. LiveKit Cloud provides maintained TURN relays, though school firewalls can still block the domains or ports required for WebRTC.

For student answer review, apply SQL step 45. In each published quiz or exam, the teacher can release answer reviews after at least one attempt is completed and all written responses are graded. Students can then review only their own attempts. Releasing answer review does not expose private written-response grading notes.

Apply SQL step 46 after step 45 and notification step 26 to send students an in-app assessment notification when answer review is released.

Apply SQL step 47 after steps 26, 37, and 43 so students receive enrollment decision alerts and their open class list updates as soon as a request is reviewed.

Apply SQL step 88 after step 47 so enrolled students see teacher-edited class details immediately in My Classes. It adds `public.classes` to the Realtime publication; existing row-level security policies continue to limit which class rows each account can receive.

Apply SQL step 89 after step 88 so enrolled students see teacher-renamed subjects immediately in My Classes. It adds public.subjects to the Realtime publication; the existing subject read policy continues to scope updates to subjects attached to accessible classes.

Apply SQL step 90 after steps 4 and 8. It returns only the next scheduled class-post timestamp to an active student enrolled in that class; it does not reveal post titles or content. The student Stream uses this time to refresh at release, with a one-minute fallback to discover newly scheduled posts. Without step 90, Realtime and focus refreshes still work, but a scheduled post can appear up to a minute after release.

Apply SQL step 79 after steps 6, 12, 13, 18, 26, 34, 37, 41, and 43. If an earlier version of step 79 was already applied, rerun the updated file: it replaces the redemption RPC signature so a resume code is checked against its exact locked attempt before it can be consumed. At three recorded proctor flags, the in-progress assessment is locked and saved answers are preserved; it is not automatically submitted. The assigned teacher reviews the flags and can issue a one-use code, which expires after 30 minutes. Students can request a missed, closed exam from **Take Exam**; the assigned teacher reviews the request and can issue a separate one-use code. Proctor flags are automated signals and may be inaccurate, so teachers should review their context. The feature requires HTTPS and the browser camera/microphone permission for its existing live-proctoring flow.

Apply SQL step 48 after steps 37 and 47 to display pending and declined class requests in the student's My Classes page. It returns only the signed-in student's requests.

Apply SQL step 49 after steps 38 and 47 so a student can retry joining a class after a teacher declines the first request.

Apply SQL step 50 after steps 37 and 47 to notify teachers when students request or retry enrollment.

Apply SQL step 80 after steps 8 and 26 so students enrolled when a teacher announcement becomes available receive an in-app notification. The catch-up RPC excludes students who joined after the announcement was published; the student notification feed calls it securely, so no scheduled job or additional Edge Function is required. If step 80 was already applied, rerun the updated file to add the enrollment-time cutoff.

Apply SQL step 81 after steps 2 and 9. It adds a login recovery RPC for accounts whose Auth user exists but whose matching profile row is missing. The RPC restores students from their signup identity metadata and invited teachers from Supabase's invitation status; it never restores or grants the super-admin role.

Apply SQL step 82 after step 41 so the assigned teacher and student can both receive and clear each other's live quiz-proctor warning events. Apply SQL step 83 after step 79 so a resumed attempt keeps its cumulative flag count and locks again on its next new proctor flag. Apply SQL step 84 after steps 41 and 79 to remove temporary proctor event rows when an attempt is submitted, expires, or otherwise closes. The table carries warning events only; LiveKit carries the live media, which is not recorded.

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

Apply SQL step 65 after steps 11 and 26 so the notification feed catches up students on assignments that have become available. The RPC checks enrollment against the assignment's actual release time. If step 65 is already applied, rerun the updated file to add the enrollment-time cutoff.

Apply SQL step 67 after steps 26, 64, and 65 so scheduled quizzes and exams notify students only after they open and only if they were enrolled by the time the assessment became available. The notification feed runs the catch-up RPC; realtime delivery also requires step 43. If step 67 is already applied, rerun the updated file to add the enrollment-time cutoff.

Apply SQL step 68 after steps 43 and 47 to refresh calendars immediately when class assignments, quizzes, or enrollment changes arrive. Row-level security limits Realtime rows to the user's classes.

Apply SQL step 69 after steps 19, 26, and 66 so students who enroll after an attendance session starts are not sent an absent result for that earlier session.

Apply SQL step 70 after step 19 so a teacher's open attendance roster refreshes as students check in. The read grant is protected by RLS and exposes check-in rows only to the active teacher assigned to that class. The policy can resolve a session's class through a limited grant to the session ID and class ID only; the secret and other session details remain RPC-only. If you already applied an earlier copy of step 70, rerun the updated file to add this supporting policy.

Apply SQL step 71 after steps 19 and 37 so only students already enrolled when attendance started can check in; this matches the attendance history and result-notification rules.

Apply SQL step 72 after steps 19, 37, and 70 so open Attendance tabs receive session start and close events. Realtime exposes only session and class IDs; session secrets remain available only through the checked attendance RPC.

Apply SQL step 73 after steps 6, 26, and 37 so a teacher can remove an enrolled student from their own class. This removes only class enrollment, preserves the student account and prior work, writes an audit event, and notifies the student.

Apply SQL step 74 after steps 6, 48, and 73 so the student's My Classes page can distinguish teacher removal from a student leaving and show how to request access again.

Apply SQL step 78 after steps 2, 3, 4, 26, and 47 to add teacher-started class video rooms, student join notifications, and realtime room status. Calls use LiveKit Cloud for group video, audio, chat, reactions, raised hands, and screen sharing. Create a LiveKit Cloud project and copy its URL and API credentials, then link the correct Supabase project, set the secrets, and deploy the server function from the repository root:

    npx supabase login
    npx supabase link --project-ref kasrkqaqvooxohaqzrgz
    npx supabase secrets set APP_ORIGIN=https://YOUR-EXACT-VERCEL-DOMAIN LIVEKIT_URL=wss://YOUR_PROJECT.livekit.cloud LIVEKIT_API_KEY=YOUR_API_KEY LIVEKIT_API_SECRET=YOUR_API_SECRET
    npx supabase functions deploy class-live-call

`APP_ORIGIN` must be the exact browser origin (scheme and hostname only, with no path or trailing slash). If a deployment returns “Edge Function returned a non-2xx status code,” check the function logs in Supabase Dashboard → Edge Functions → `class-live-call` → Logs. HTTP 404 means the function is missing or deployed to a different project; 401 means the login token could not be verified; 403 means the caller is not the assigned teacher, the class is inactive, or the origin does not match; 503 means a required secret is missing or `LIVEKIT_URL` is invalid; 502 usually means LiveKit rejected the room operation. The UI now displays the response body and status where available.

For updated code, redeploy the function after setting or changing the secrets:

    npx supabase functions deploy class-live-call

The function also uses the existing `APP_ORIGIN` and Supabase function runtime secrets. Keep the LiveKit API secret in Supabase secrets; never add it to `.env` or browser code. In each subject, the teacher can open its associated class's Live class room. Students receive a notification when the teacher starts and can join from that class. Only active enrolled students and the assigned teacher are issued room tokens. Ending the session deletes the LiveKit room and disconnects everyone.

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

