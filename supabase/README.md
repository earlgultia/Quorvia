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

If earlier steps have already run, apply only the new later step. These files are setup SQL, not a migration runner; do not rerun completed steps unless repairing one.

## First super-admin account

Create an account through Create account after step 2. It must include a Student ID. After applying the steps, promote that account in SQL Editor as the project owner (replace the email):

    update public.profiles
    set role = 'super_admin'
    where id = (select id from auth.users where lower(email) = lower('admin@example.com'));

## Teacher invitations

Only active super admins can invite teachers. Deploy the Edge Function and set the app's exact browser origin:

    supabase functions deploy invite-user
    supabase secrets set APP_ORIGIN=https://your-app-domain.example

Supabase provides project URL, anon key, and service-role key inside the function runtime. Do not put the service-role key in `.env` or frontend code. For local use, set `APP_ORIGIN` to the local app origin. Add the app URL to Supabase Auth redirect URL settings so invitation links return to Quorvia.

