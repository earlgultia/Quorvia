# Development progress

## Phase 1 — Foundation

- [x] React, TypeScript, Vite, Tailwind CSS, and shared shadcn-style UI primitives.
- [x] Supabase client configuration and Auth signup/sign-in.
- [x] Role-gated app shell and password recovery/update flow.
- [x] Zod and React Hook Form validation.
- [x] Profile, academic structure, class, enrollment, and RLS SQL scripts.
- [x] Live class listing, teacher class creation, and student code-join interface.
- [x] Production build passes.
- [ ] Apply SQL to a Supabase development project and verify access with real role accounts.

## Phase 2 — Administration (in progress)

- [x] Super-admin-only administration route.
- [x] Live teacher, student, and class totals.
- [x] Add/remove academic years and set the current year.
- [x] Add/remove subjects.
- [x] Add/remove semesters and grading periods with date-boundary validation.
- [x] Edit academic years and subjects.
- [x] Manage existing account roles and active status through audited admin RPC; filter and export accounts as CSV.
- [x] Student self-signup requires Student ID, first name, and last name; middle name is optional.
- [x] Teacher invitations are super-admin-only through a server-verified Edge Function.
- [ ] Deploy the invite function and verify email delivery/role assignment in Supabase.
- [x] Super admins can preview and bulk-invite up to 100 teachers from CSV using the verified invite function.
- [x] Archive/reopen classes and review enrollment requests through audited server functions.
- [x] Reassign teachers and edit class details through audited admin function.
- [x] Academic semesters and grading periods.
- [x] School-wide passing threshold and configurable percentage grade bands, saved atomically and audited (SQL step 15).

## Later phases

- [x] Phase 3 started: class stream, topics, and comments are implemented.
- [x] Phase 4 started: teacher assignment publishing, text/link/private-file student submissions, late-work rules, resubmission option, and returned grades.
- [x] Phase 4: reusable multiple-choice question bank, timed quiz publishing, attempt limits, and server-side scoring.
- [x] Phase 4: objective timed examination activities use the same controlled quiz attempt and scoring flow.
- [x] Phase 4: written-response questions and teacher grading for mixed objective/written quizzes and exams.
- [x] Phase 4: true/false question authoring, validation, autosave, and secure scoring.
- [x] Phase 4: teachers can set the default question order before publishing timed assessments.
- [ ] Phase 4 remaining: additional question types and richer assessment authoring.
- [x] Phase 5 started: server-side exam answer autosave, response restoration on resume, and deterministic question order randomization.
- [x] Phase 5: database guards lock published quiz/exam settings and question lists while preserving student attempt history (SQL step 17).
- [x] Phase 5: timed-out attempts retain autosaved scores and written answers for grading, and finalize automatically when a class is opened (SQL step 18).
- [ ] Phase 5 remaining: broader attempt security controls and optional proctoring.
- [x] Phase 6 started: timed attendance sessions with rotating check-in codes, QR check-in links, enrollment checks, rate limits, and teacher attendance views (SQL step 19).
- [x] Phase 6: completed-session present/absent reports, date filtering, summary totals, and CSV export (SQL step 20).
- [ ] Phase 6 remaining: attendance summaries by academic period and broader reporting.
- [x] Phase 7 started: class-wide weighted assignment/assessment gradebook, school grade-band calculations, and private teacher-published grade snapshots (SQL step 21).
- [x] Phase 7: assign work to academic grading periods and calculate, publish, and view period-specific grades; retain an all-period gradebook view (SQL step 22).
- [ ] Phase 7 remaining: additional calculation rules and broader grade publishing controls.
- [x] Phase 7: gradebook, calculations, and grade publishing.
- [x] Super-admin workspace with a dedicated overview, role-based navigation, and direct links to academic setup, classes/enrollment, user access, and grading policy.
- [x] Super-admin sidebar destinations open separate pages for academic setup, classes/enrollment, user accounts, school policy, profile, and settings.
- [x] User accounts has a landing page and separate directories for teachers, students, super admins, plus a dedicated teacher invitations page.
- [x] Super admins can create classes and assign active teachers through an audited database function (SQL step 23).
- [ ] Phase 8: student portal and academic records.
- [ ] Phase 9: reports, exports, notifications, and hardening.

Phase 3 remaining: additional classroom actions. Apply SQL steps 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, and 23 and verify them in Supabase.





## Phase 3 — Classroom (in progress)

- [x] Classroom stream: topic filtering, teacher announcements/reminders, scheduling, edit/delete/pin, and comments.
- [x] Topic create/delete actions and class-scoped access policies.
- [x] Secure class material uploads and shared web links with topic organization.
- [x] Class People view with roster search by Student ID.
- [x] Safe link preview cards for web URLs in stream posts and shared class materials.
- [x] Assignment publishing, student submissions, private file handling, and teacher grading (SQL step 11).
- [x] Quiz activity module with class question bank and secure timed attempts (SQL step 12).
- [x] Timed examination activities (SQL step 12).
- [x] Written-response questions, teacher scoring, and feedback on quiz/exam attempts (SQL step 13).
- [ ] Additional assessment question types and authoring improvements (Phase 4; true/false is implemented).





