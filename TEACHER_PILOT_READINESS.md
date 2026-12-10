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
4. Confirm the `invite-user` Edge Function is deployed. Set its `APP_ORIGIN` secret to the exact HTTPS app origin, and allow the password setup/reset redirect URL in Supabase Auth. Send one invitation to a test teacher and verify the email, password setup, and teacher role before inviting the pilot group.
5. After deploying an app version that includes avatar cleanup, redeploy `delete-account`. Verify account deletion only with a disposable test account; it permanently deletes that account and its stored profile picture.
6. Create one test teacher, one class, and a few test student accounts. Use test data until the pilot passes.

## Pilot workflow

- [ ] Teacher accepts invitation, sets a password, signs in, and remains signed in after refreshing the page.
- [ ] Sign the same disposable account in on a second device and confirm the earlier session is signed out; then sign back in on the intended device.
- [ ] Teacher creates a subject and class; a student creates an account with Student ID and joins using the class code. If approval is required, verify teacher alert, approval/decline, student status, cancel, and retry flows.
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
- [ ] End the attendance session and confirm each enrolled student receives the correct present/absent alert, which opens that class's Attendance tab.
- [ ] Teacher publishes a quiz; student grants camera/microphone permission, starts, saves answers, and submits; teacher can view the attempt and grade written answers.
- [ ] Keep the student dashboard open while submitting an assignment or quiz; confirm the completed activity leaves Coming up without refreshing the page (Realtime requires SQL steps 43 and 55).
- [ ] Teacher edits an authored question-bank entry and confirms a question tied to a published assessment or attempt remains locked.
- [ ] Teacher releases answer review after grading; student receives the alert and can review their own answers. Confirm students see authored explanations only after release.
- [ ] Teacher computes and publishes class grades; the student can see the published grade in the class and Reports page.
- [ ] Teacher opens Reports, switches between attendance and published grades, and exports the class's published grade snapshots to CSV.
- [ ] Teacher and student can export their relevant CSV records; sign-out and sign-in work on each account.
- [ ] Teacher and student can upload and preview a profile picture; confirm JPEG upload on iOS, compressed output, and the 15-day change limit. Do not use an account whose picture should be retained for this check.

## Device and proctoring check

Run the quiz attempt on desktop Chrome, Android Chrome, and iOS Safari before using a monitored assessment with a real class. The site must be HTTPS, and students must grant camera and microphone access. Live media is peer-to-peer and is not recorded. The current configuration has no TURN relay, so restrictive school or mobile networks may prevent the teacher from receiving the live stream. Browser code cannot block OS screenshots or another phone's camera; the watermark and client-side signals are deterrents and review aids, not guarantees.

- [ ] Student can discard a saved assignment draft before or after an assignment closes and confirm its private file is removed without changing an existing submission.

## Go/no-go

Start the teacher pilot after the invite flow and the core class, assignment, attendance, and grade workflows pass with test accounts. Keep monitored quizzes out of high-stakes use until the device/network check passes. Record any failed step with the account role, device/browser, and visible error so it can be fixed before expanding the pilot.
