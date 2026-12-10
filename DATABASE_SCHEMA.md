# Database schema — current foundation

All primary keys use PostgreSQL UUIDs. Authenticated access is controlled by row-level security and the numbered SQL scripts under `supabase/`.

| Table | Purpose | Access |
|---|---|---|
| `profiles` | App profile linked to `auth.users`, with role and basic user details. | Users read their own row; active admins can read all. Users can update only permitted profile columns. Roles and activation change through an audited admin function. |
| `academic_years` | Legacy school-year structure retained in the database. | Not required by the current teacher-owned setup flow. |
| `semesters` | Legacy semester structure retained for existing records. | Not required to create a subject or class. Date trigger still validates legacy rows. |
| `grading_periods` | Legacy grading-period structure retained for existing records. | Teachers compute and publish class grades when ready; no period setup is required. |
| `school_grading_policies` | School-wide passing percentage and policy update time. | Signed-in users read; active super admins update through a guarded function. |
| `school_grade_bands` | Configurable percentage thresholds, labels, and descriptions. | Signed-in users read; active super admins replace the scale through a guarded function. |
| `class_gradebook_settings` | Per-class assignment/assessment weights and last grade publication metadata. | No direct client table access; authorized teacher/admin RPCs manage it. |
| `class_published_grades` | Student grade snapshots and school grade band at publication time. | Students can read only their own rows while actively enrolled (step 75); assigned teachers can read rows for their own classes (step 76). The guarded RPCs remain the grade display sources. |
| `assignments.grading_period_id`, `quizzes.grading_period_id` | Legacy optional links to grading periods. | Current authoring does not ask teachers to select a period; teachers decide when to compute and publish class grades. |
| `subjects` | Teacher-owned subject list. | Teachers manage their own subjects; students see classes they are enrolled in. |
| `classes` | Teacher-owned class, enrollment code, and active/archive state. | Assigned teachers manage their classes; enrolled students access their classes. Legacy academic links remain optional. |
| `class_enrollments` | Student join requests and enrollment state. | Students read their rows; assigned teachers/admins review and manage. Joining uses a code RPC, avoiding public class lookup. |
| `attendance_sessions` | Teacher-started, time-limited attendance windows with a private rotating-code secret. | No direct client table access; authorized attendance RPCs only. |
| `attendance_records` | One check-in timestamp per student and attendance session. | No direct client table access; students check in through a verified RPC and teachers read the class roster through an authorized RPC. |
| `attendance_checkin_failures` | Recent invalid code attempts used to rate-limit check-in guesses. | No direct client table access. |
| `audit_logs` | Administrative account, class, and enrollment changes. | Active admins read. Writes are performed by trusted database functions. |
| `class_materials` | Class-scoped uploaded files and shared links. | Enrolled students read; assigned teachers manage. File objects live in the private `class-materials` bucket. |
| `assignments`, `assignment_submissions` | Teacher assignments, student responses/files, and returned scores/feedback. | Teacher/class membership policies and guarded submission/grading RPCs enforce access. Submission files live in the private `assignment-submissions` bucket. |
| `assignment_submission_drafts` | Student-only text, link, and file drafts before submission. | Only the owning student can access draft rows/files; teachers see work after submission. |
| `question_bank`, `quizzes`, `quiz_questions`, `quiz_attempts`, `quiz_attempt_answers` | Class question bank, timed quizzes/exams, attempts, autosaved answers, and grading. | Answer keys are hidden from students during attempts and exposed only through guarded teacher functions or released student reviews. |
| `user_notifications` | In-app class, assignment, assessment, enrollment, submission, and grade alerts. | Recipient-only reads; trusted database functions create notifications. Realtime updates require the applicable numbered SQL steps. |

## Roles and account setup

`public.app_role` is `super_admin`, `teacher`, or `student`. Signup creates a student profile. The first admin is promoted by the trusted project owner. Later role and active-status changes use `admin_set_profile_access`, which prevents self-demotion/deactivation and prevents removing the last active admin.

## Secure class functions

- `join_class_with_code(text)` verifies the caller is an active student and the class is active, then creates one pending or enrolled record based on class settings. Duplicate requests return the existing status.
- `regenerate_class_enrollment_code(uuid)` lets an assigned teacher or admin rotate the code.
- `admin_review_enrollment(uuid, boolean)` checks class authority, sets the review status with database time, and records an audit event.
- `set_class_active(uuid, boolean)` checks class authority and records archive/reopen changes.
- Step 6 removes direct student enrollment inserts so joins must use the checked function.

## Current implementation and readiness

The numbered SQL set now covers the teacher-owned workflow: teacher subjects/classes, student enrollment review, class posts and materials, assignments and private drafts, quizzes/exams with autosave and released reviews, attendance sessions/reports, grade computation and published snapshots, profile pictures, notifications, single-active-session enforcement, and account cleanup. The app also includes student academic records, teacher reports, live proctoring, and CSV/PDF exports.

This document describes implemented database features; it does not mean that every step has already been applied to the connected Supabase project. Use `supabase/README.md` as the operational checklist. The production project still needs a step-by-step SQL audit and the account/device pilot in `TEACHER_PILOT_READINESS.md`.

The landing page may describe the teacher subscription offer, but checkout, recurring billing, and paid-access enforcement are not part of the current implementation.

The current operating model is individual-teacher owned: the Super Admin invites and manages teacher accounts, while each teacher creates subjects and classes, approves students, runs classwork and attendance, and decides when to compute grades. The legacy academic-year and semester tables are retained in the database but are not a prerequisite for this workflow.

Step 6 adds the `audit_logs` table and guarded functions for account role/status changes, enrollment review, and class archive/reopen. It removes the direct student insert policy; student joins must use the validated step 5 RPC. Academic date triggers validate legacy semester and grading-period rows; they do not add academic setup to the current teacher workflow.

Step 7 adds `admin_update_class(...)` for audited class detail changes and teacher reassignment. Only an active super admin may call it, and the selected teacher must have an active teacher profile.

Step 15 adds a school-wide passing threshold and editable percentage-to-grade bands. Active super admins save the policy atomically through `save_school_grading_policy(...)`; each change is recorded in `audit_logs`.

Step 19 adds locked attendance session and check-in tables with rotating server-verified codes; step 20 exposes completed-session reports to assigned teachers and active administrators through `get_class_attendance_report(...)`.

Step 21 adds a class-wide gradebook. Returned assignments and completed quizzes/exams are weighted by class settings; the school passing threshold and grade bands determine the calculated mark. Teachers publish snapshots through a guarded function, while enrolled students can read only their own published grade.

Step 22 adds legacy grading-period links to assignments and quizzes. Existing records can still use these links, but current grade computation does not require periods: teachers calculate and publish grades whenever they decide a grading point is reached.

Step 23 adds `admin_create_class(...)`, an active-super-admin-only function that assigns a new class to an active teacher and records the creation in `audit_logs`.

The admin invitation UI calls `supabase/functions/invite-user`. Deploy the function and set `APP_ORIGIN` as described in `README.md`; Supabase supplies the service-role secret only inside the function runtime. The function verifies the caller token and active super-admin profile before sending student/teacher invites.

## Classroom stream schema

Step 8 adds `class_topics`, `class_posts`, and `post_comments`. RLS limits topic and post access to enrolled students, assigned teachers, and active admins. Only class teachers/admins manage topics and posts; class members can comment on published posts. A trigger prevents a post from linking a topic from another class. Post and comment rows are added to Supabase Realtime when its standard publication exists.

Step 8 also lets class participants resolve basic profile names for people in their shared classes. Other profiles remain hidden by RLS.


## Student identity

Step 9 adds `profiles.middle_name` and requires new self-registered student accounts to provide `student_number`, first name, and last name. Middle name is optional. The Auth trigger assigns the student role for public signups and the teacher role for trusted Auth invitations. Existing student rows without an ID receive a clearly marked `LEGACY-...` value so they can be replaced with the school ID from the super-admin user list. Student ID changes are normalized and audited.


Step 10 creates `class_materials`, a private `class-materials` Storage bucket, membership-based read rules, teacher/admin upload/delete rules, and `get_class_people(uuid)`. File paths begin with the class UUID so Storage RLS can enforce the class membership. The roster function returns only the teacher and students in a class that the caller is authorized to access.

## Later database steps

- Steps 24–31 add student academic records and summaries, attendance reports/history, and student class notifications.
- Steps 32–35 add private quiz drafts, true/false, multiple-select, numeric, and exact-match written response support with server-side validation/scoring.
- Steps 36–40 add single-active-login enforcement, teacher-owned subject/class management, student class-leave history, and account deletion support.
- Steps 41–58 add live proctoring signaling, teacher submission alerts, published answer reviews, enrollment decision notifications/retries, assignment return alerts, attendance/material alerts, Realtime refresh, avatar storage/cooldown, and teacher-published grade reports.
- Steps 59–74 add private student assignment drafts and file drafts, scheduled assignment enforcement, teacher assignment drafts, released question explanations, assignment-change alerts, scheduled assignment and assessment alert catch-up, attendance enrollment-time controls, Realtime class calendars and attendance views, audited teacher roster removal, and student-visible enrollment outcomes.
- Steps 75–79 add private Realtime access to published grades, a read-only teacher pilot preflight, class-scoped LiveKit room state, persistent exam flags and lock recovery codes, and teacher-approved missed-exam access codes.

Read the comments at the top of each numbered SQL file for its exact prerequisites. Steps 63–65 extend existing guarded functions and require their earlier base steps to be applied first.
