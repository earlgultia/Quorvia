# Quorvia teacher pilot readiness

## Current state

- The web app production build passes locally.
- Dashboard routes and classroom tabs load on demand. Shared React, Supabase, Router, and icon dependencies now build as separate cacheable chunks; the app entry is about 50 KB minified and the classroom route chunk is about 15 KB. A cold load still downloads the required shared runtime chunks.
- Core teacher and student workflows are implemented.
- A live Supabase pilot is **not yet verified**. SQL deployment state, invitation email delivery, and camera/microphone behavior must be checked in the target project and on the test devices.

## Before inviting pilot teachers

1. Deploy the current app build to the intended HTTPS site.
   - Open the installed PWA once while online after each deployment so its service worker can activate and replace the previous shell/cache.
2. In Supabase, use `supabase/README.md` as the SQL source of truth. On a new project, apply the numbered SQL files in order. On the existing project, check which steps have already run and apply only missing steps; do not blindly rerun earlier scripts.
3. Confirm these later steps are applied when using their features:
   - Step 36 for single active login sessions; signing in on a second device replaces the first session.
   - Step 26 for student class notifications.
   - Steps 37–39 for teacher-owned subjects/classes and student leave history.
   - Step 41 for live quiz/exam camera and microphone signaling.
   - Steps 42–43 for teacher submission alerts and live notification refresh.
   - Step 44 for locking assignment details after submissions arrive.
   - Step 45 for teacher-controlled student answer reviews.
   - Step 46 after steps 26 and 45 for answer-review notifications.
   - Steps 47–48 for enrollment decisions, realtime updates, and student request status.
   - Steps 49–50 for retrying declined requests and teacher enrollment alerts.
   - Step 51 for student alerts when assignment grades and feedback are returned.
   - Step 52 after steps 19 and 26 for attendance-open alerts.
   - Step 53 after steps 10 and 26 for shared-material alerts.
   - Step 54 after step 43 for realtime material list updates.
   - Step 55 after step 43 for realtime teacher gradebook results.
   - Step 56 after step 2 for private profile-avatar storage and the 15-day picture-change limit.
   - Step 57 after step 56 for JPEG uploads from iOS browsers that cannot encode WebP.
   - Step 58 after step 22 for teacher-only published-grade reports and CSV export.
   - Step 59 after step 11 for private student assignment response drafts.
   - Step 60 after steps 11 and 59 for private assignment draft file uploads; redeploy `delete-account` after applying it.
   - Step 61 to enforce scheduled assignment release times in the database.
   - Step 63 after step 45 to include teacher-authored explanations in released student answer reviews.
   - Step 64 after steps 26 and 62 to notify students when published assignments change or reopen; realtime classwork refresh also needs step 43.
   - Step 65 after steps 11 and 26 to catch up scheduled-assignment alerts after their release time.
   - Step 66 after steps 19 and 26 to notify students of their attendance result when the teacher ends a session; realtime also needs step 43.
   - Step 67 after steps 26, 64, and 65 so scheduled quizzes/exams alert students only after opening; realtime also needs step 43.
   - Step 68 after steps 43 and 47 so open calendars refresh after assignment, quiz, and enrollment changes.
   - Step 69 after steps 19, 26, and 66 so late-enrolled students are not marked absent for sessions that started before they joined.
   - Step 70 after step 19 so assigned teachers can receive secure realtime attendance check-in updates. If an earlier step-70 file was applied, rerun the current file to add its limited session lookup policy.
   - Step 71 after steps 19 and 37 so only students enrolled when the session began may check in.
   - Step 72 after steps 19, 37, and 70 so open Attendance tabs refresh on session start/end.
   - Step 73 after steps 6, 26, and 37 so assigned teachers can remove a student from their class without deleting the account.
   - Step 74 after steps 6, 48, and 73 so students can see whether they left or were removed and how to request access again.
   - Step 75 after steps 21, 22, and 36 so enrolled students receive private realtime updates when their teacher publishes grades.
   - Step 76 after steps 21, 22, and 36 so teacher Gradebooks and Reports receive realtime grade-publication updates only for classes they own.
   - Run `supabase/77_teacher_pilot_preflight.sql` in SQL Editor to check key core and later-step objects, version-specific function logic, and Realtime publication. It is read-only and does not replace checking each feature with test teacher/student accounts.
4. Confirm the `invite-user` Edge Function is deployed. Set its `APP_ORIGIN` secret to the exact HTTPS app origin, and allow the password setup/reset redirect URL in Supabase Auth. Send one invitation to a test teacher and verify the email, password setup, and teacher role before inviting the pilot group.
5. After deploying an app version that includes avatar cleanup, redeploy `delete-account`. Verify account deletion only with a disposable test account; it permanently deletes that account and its stored profile picture.
6. Create one test teacher, one class, and a few test student accounts. Use test data until the pilot passes.

## Pilot workflow

- [ ] Teacher accepts invitation, sets a password, signs in, and remains signed in after refreshing the page.
- [ ] On a fresh teacher account, confirm the dashboard directs the teacher to share a class code, then directs them to publish classwork once students are enrolled.
- [ ] Sign the same disposable account in on a second device and confirm the earlier session is signed out; then sign back in on the intended device.
- [ ] Teacher creates a subject and class; a student creates an account with Student ID and joins using the class code. If approval is required, verify teacher alert, approval/decline, student status, cancel, and retry flows.
- [ ] Teacher removes a test student from their class; confirm the student loses class access and receives the alert while their account remains.
- [ ] Confirm the student My Classes page explains that the teacher removed access and how to request to rejoin; repeat after a student leaves voluntarily and confirm the wording differs.
- [ ] Teacher shares a class material, posts a class update, and publishes an assignment; student receives the material alert, can read and submit work, then receives a returned-grade alert and opens the returned submission.
- [ ] Confirm each returned assignment also appears in the student dashboard’s Recently returned list and opens the matching submission.
- [ ] Teacher uses the assignment roster filters to review work needing grading, returned work, and missing submissions; verify the counts and CSV roster match the class.
- [ ] Teacher duplicates an assignment, checks the copied details and fresh dates, then publishes it for the intended class.
- [ ] Teacher saves an assignment draft, confirms it is visible only in the teacher view, publishes it, and confirms a student can then open and submit it.
- [ ] Keep a student's classwork open while the teacher changes a published assignment's due date or reopens it; verify the alert opens the assignment and the student view updates.
- [ ] Teacher switches among Drafts, Published assignments, and Archived assignments on a phone and desktop; each view shows only its matching work.
- [ ] Student enters a text or link response, navigates away, reopens the assignment, and confirms the private draft restores; submit it and confirm the draft is cleared. Uploaded files should remain in private draft storage and hidden from the teacher until submission.
- [ ] Student assignment list correctly labels open, scheduled, overdue, draft saved, submitted, and returned work. Verify scheduled/open and open/overdue labels change without a reload at the configured times.
- [ ] Schedule an assignment for later; confirm students can prepare a draft but cannot submit or resubmit before its availability time, including through a direct API request.
- [ ] Open the student notification feed before a scheduled assignment opens, then load it again after the opening time; confirm the alert appears only after release and opens the assignment.
- [ ] Open the student notification feed before a scheduled quiz/exam opens, then load it again after opening; confirm no early alert appears and the catch-up alert opens the assessment.
- [ ] For assignments that reject late work, confirm the student form closes after the due time and a saved draft remains private and clearly marked as not submittable.
- [ ] Confirm submitted assignments and exhausted assessments disappear from Coming up, and tapping a remaining item opens the exact classwork entry.
- [ ] Student attaches a supported file, confirms it is saved as a private draft, navigates away and back, then submits; teacher must not see the draft file before submission.
- [ ] Teacher starts attendance; enrolled students receive an alert that opens the Attendance tab, can check in by QR and rotating code, and the teacher can see the record.
- [ ] Keep the teacher attendance roster open while students check in; confirm each student appears without waiting for the polling fallback (SQL step 70).
- [ ] Keep the teacher attendance report open while finalizing a session; confirm completed-session rows and totals update immediately (SQL step 72).
- [ ] Keep the student Attendance tab open while a teacher starts and ends a session; confirm the card updates without a reload (SQL step 72).
- [ ] End the attendance session and confirm each enrolled student receives the correct present/absent alert, which opens that class's Attendance tab.
- [ ] Join a student while attendance is already open, then end the session; confirm that student receives no absent alert for a session started before enrollment (SQL step 69).
- [ ] Join a student after attendance starts and try the rotating code and QR; confirm check-in is denied and no attendance record is created (SQL step 71).
- [ ] Keep a student's class attendance history open while the teacher finalizes a session; confirm the present/absent row appears without reloading (SQL steps 43 and 66).
- [ ] Keep a student's dashboard open while the teacher ends attendance and publishes grades; confirm the attendance and grade summary cards update without a reload (SQL steps 43 and 66).
- [ ] Teacher publishes a quiz; student grants camera/microphone permission, starts, saves answers, and submits; teacher can view the attempt and grade written answers.
- [ ] Keep the student dashboard open while submitting an assignment or quiz; confirm the completed activity leaves Coming up without refreshing the page (Realtime requires SQL steps 43 and 55).
- [ ] Keep the calendar open in one tab while creating or publishing an assignment/quiz in another; confirm the agenda updates without a manual reload (SQL step 68).
- [ ] Keep the student calendar open while completing an assignment or using the final quiz attempt elsewhere; confirm completed events disappear without reloading (SQL steps 55 and 68).
- [ ] Teacher edits an authored question-bank entry and confirms a question tied to a published assessment or attempt remains locked.
- [ ] Teacher releases answer review after grading; student receives the alert and can review their own answers. Confirm students see authored explanations only after release.
- [ ] Teacher computes and publishes class grades; the student can see the published grade in the class and Reports page.
- [ ] Teacher opens Reports, switches between attendance and published grades, and exports the class's published grade snapshots to CSV.
- [ ] Keep a teacher Gradebook or grade Report open while publishing from another tab; confirm its published results update without a manual reload (SQL step 76).
- [ ] Keep the teacher report open while publishing a grade in another tab; confirm the report updates on its quiet refresh or when returning focus, without clearing the current table.
- [ ] Teacher and student can export their relevant CSV records; sign-out and sign-in work on each account.
- [ ] Teacher and student can upload and preview a profile picture; confirm JPEG upload on iOS, compressed output, and the 15-day change limit. Do not use an account whose picture should be retained for this check.
- [ ] Apply SQL step 79. Trigger three distinct proctor flags during a student attempt; confirm the attempt locks with saved answers intact, the teacher gets an alert, and the teacher-issued code resumes that attempt once.
- [ ] With an enrolled student, request access to a closed exam from **Take Exam**; confirm the assigned teacher sees the reason, issues a code, and the student can start that exam once with the configured time limit.

## Device and proctoring check

Run the quiz attempt on desktop Chrome, Android Chrome, and iOS Safari before using a monitored assessment with a real class. The site must be HTTPS, and students must grant camera and microphone access. Live media is peer-to-peer and is not recorded. The current configuration has no TURN relay, so restrictive school or mobile networks may prevent the teacher from receiving the live stream. Browser code cannot block OS screenshots or another phone's camera; the watermark and client-side signals are deterrents and review aids, not guarantees.

- [ ] Student can discard a saved assignment draft before or after an assignment closes and confirm its private file is removed without changing an existing submission.

## Go/no-go

Start the teacher pilot after the invite flow and the core class, assignment, attendance, and grade workflows pass with test accounts. Keep monitored quizzes out of high-stakes use until the device/network check passes. Record any failed step with the account role, device/browser, and visible error so it can be fixed before expanding the pilot.
