# Quorvia teacher pilot readiness

## Current state

- The web app production build passed in an earlier local run; the current working tree has not been rebuilt in this turn.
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
   - Step 80 for scheduled class-announcement notifications.
   - Step 81 for safe login profile recovery.
   - Step 82 for two-way proctor warning-event delivery.
   - Step 83 so a resumed exam locks again after its next new flag.
   - Step 84 to clear transient proctor event rows when an attempt closes.
   - Step 85 to remove legacy SDP/ICE messages, restrict proctor event types, and cap temporary event payloads at 2 KB.
   - Step 86 after steps 47 and 50 so enrollment-request alerts clear when a teacher approves, declines, or a student cancels a request.
   - Step 87 after steps 47 and 79 so missed-exam request alerts clear when a teacher issues/declines a code or the student redeems it.
   - Step 88 after step 47 so enrolled students receive live class-detail updates when a teacher edits a class.
   - Step 89 after step 88 so enrolled students receive live subject-name updates when a teacher renames a subject.
   - Step 90 after steps 4 and 8 so an open student Stream can refresh at the exact scheduled-post release time without exposing scheduled post content.
   - Run the current `supabase/77_teacher_pilot_preflight.sql` in SQL Editor to check key core and later-step objects, version-specific function logic, RLS policies, and Realtime publication through step 90. It is read-only and does not replace checking each feature with test teacher/student accounts.
   - Deploy the current `class-live-call` Edge Function after the app update so assessment rooms issue separate student-publish and teacher-subscribe tokens.
4. Confirm the `invite-user` Edge Function is deployed. Set its `APP_ORIGIN` secret to the exact HTTPS app origin, and allow the password setup/reset redirect URL in Supabase Auth. Send one invitation to a test teacher and verify the email, password setup, and teacher role before inviting the pilot group.
5. After deploying an app version that includes avatar cleanup, redeploy `delete-account`. Verify account deletion only with a disposable test account; it permanently deletes that account and its stored profile picture.
6. Create one test teacher, one class, and a few test student accounts. Use test data until the pilot passes.

## Pilot workflow

- [ ] In Teacher Reports, change attendance dates/status or grade result filters, clear them, and confirm the default report view returns. Print or save each report as PDF and check the class name, date range, summary, and table appear without app navigation or controls.
- [ ] Keep Teacher Reports open while renaming a class in another tab; confirm its class selector and report heading update without a page reload (requires SQL step 88).
- [ ] Open both Teacher Reports views on a narrow Android or iOS screen; confirm each row displays its field labels and values without needing sideways scrolling, then verify print output remains a table.
- [ ] On Android Chrome and iOS Safari, confirm the Class Reports title, **Print / Save PDF**, and **Refresh** buttons remain readable and do not overlap at narrow screen widths.
- [ ] From the teacher dashboard, open an upcoming quiz or exam and confirm Classwork selects and scrolls to that exact assessment.
- [ ] From the teacher dashboard, open an upcoming assignment and confirm Classwork selects and scrolls to that assignment; confirm drafts and archived work are not listed.
- [ ] From the teacher dashboard review queue, open a pending assignment and quiz/exam; confirm each destination selects the matching work item, assignment submissions are filtered to **To grade**, and archived items open in their archived views.
- [ ] Keep the teacher dashboard open while publishing an assignment, receiving a submission, and grading a quiz attempt; confirm the due-work and review counts update without a page reload (requires Realtime publication for those tables).
- [ ] Keep quiz Classwork open for one class while a student submits an attempt in that class and another class; confirm current-class work refreshes and the unrelated attempt does not trigger a reload (requires Realtime publication for quiz tables).
- [ ] Simulate a failed pending-grading query while the dashboard has existing data; confirm the previous complete summary and review queue remain together rather than showing a mixed snapshot.
- [ ] After grading all pending work, confirm the dashboard shows **All caught up**; simulate a refresh error and confirm it does not claim the queue is empty.

- [ ] Teacher accepts invitation, sets a password, signs in, and remains signed in after refreshing the page.
- [ ] Test Google sign-in with an already registered student account and an unrelated Google account; the registered account enters its workspace, while the unrelated account is returned to login with registration guidance.
- [ ] On a fresh teacher account, confirm the dashboard directs the teacher to share a class code, then directs them to publish classwork once students are enrolled.
- [ ] Sign the same disposable account in on a second device and confirm the earlier session is signed out; then sign back in on the intended device.
- [ ] Teacher creates a subject and class; a student creates an account with Student ID and joins using the class code. If approval is required, verify teacher alert, approval/decline, student status, cancel, and retry flows.
- [ ] On a phone, use **Share invite** on a teacher class card and confirm the share sheet includes the class code and the `/classes` link; on a browser without native sharing, confirm the invitation is copied and can be pasted.
- [ ] Teacher edits a class name, section, room, subject, and approval rule; confirm the selected subject belongs to that teacher and saved changes appear in teacher/student views. Verify pending requests and existing enrollments remain unchanged when the approval rule changes.
- [ ] Teacher archives and reopens a class; confirm students lose and regain access, class records remain, the class code stops and resumes accepting joins, and each change is audited.
- [ ] Teacher regenerates a class code after confirmation; verify the old code can no longer enroll a new student and already enrolled students keep class access.
- [ ] Keep a student or teacher inside a class while another tab edits its name, section, or room; confirm the open classroom heading updates immediately (requires SQL step 88).
- [ ] Keep the teacher subject library open while changing a class's subject in another tab; confirm the usage count and class live-call link update (requires SQL steps 88–89), also confirm changes made in another tab appear when the subject page regains focus.
- [ ] With steps 86 and 87 applied, confirm the teacher's pending enrollment alert clears when the request is approved or declined, and the missed-exam alert clears when a code is issued, declined, or redeemed.
- [ ] Teacher removes a test student from their class; confirm the student loses class access and receives the alert while their account remains.
- [ ] In the class People tab, export the roster and confirm it contains only enrolled students, Student IDs, and enrollment dates; open it in a spreadsheet and verify names with commas/quotes display correctly.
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
- [ ] With step 65 updated, enroll a student after an assignment's release time; confirm notification catch-up does not send that student a retroactive alert for it.
- [ ] Open the student notification feed before a scheduled quiz/exam opens, then load it again after opening; confirm no early alert appears and the catch-up alert opens the assessment.
- [ ] With step 67 updated, enroll a student after an assessment became available; confirm notification catch-up does not send that student a retroactive alert for it.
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
- [ ] While monitoring, confirm the teacher status reflects incoming camera and microphone tracks separately, updates if either track mutes or ends, and gives a recovery hint if tracks do not arrive; a connected WebRTC transport alone must not be reported as live video and audio.
- [ ] Apply SQL step 84; submit or expire a monitored attempt and confirm its temporary `quiz_proctor_signals` rows are removed while the attempt result and proctor-flag audit history remain.
- [ ] On Android Chrome and iOS Safari, deny camera or microphone permission once; confirm the student sees browser-specific recovery guidance, the assessment does not start, and a resumed attempt keeps its saved answers. Re-enable permission and confirm retry works.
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
- [ ] Apply SQL step 83. After the teacher resumes that attempt, trigger one new proctor flag and confirm it locks again, preserves the student's answers, and notifies the teacher again.
- [ ] For a missed-exam code, confirm the assigned teacher sees the student's reason, the approval generates a one-use code that expires after 30 minutes, and redemption opens the matching exam attempt. Try the code from another student, reuse it, and retry after expiry; each must fail without creating another attempt.
- [ ] Apply SQL step 81 on a disposable account with a missing profile row; confirm login restores only that account's eligible student or invited-teacher profile and does not allow a client-selected role.
- [ ] Apply SQL step 82; keep the student's quiz open while the teacher opens and closes live view, then confirm warning events work in both directions and the teacher receives the student's live media only after camera/microphone permission.
- [ ] Apply SQL step 80; schedule a class announcement, confirm no notification appears before its `published_at` time, then confirm an enrolled student receives one notification after it becomes available and a non-enrolled student receives none.
- [ ] In the Stream composer, choose a future publish time and confirm the action changes to **Schedule post**; clear the time and confirm it returns to **Publish post**.
- [ ] Apply SQL step 90; keep a student's Stream open before a scheduled post releases and confirm it appears at its scheduled time without navigating away. Confirm the release lookup returns no title or message content.
- [ ] With step 80 updated, enroll a student after an older announcement was published; confirm the notification catch-up does not send that student a retroactive alert for the old post.
- [ ] With an enrolled student, request access to a closed exam from **Take Exam**; confirm the assigned teacher sees the reason, issues a code, and the student can start that exam once with the configured time limit.

## Device and proctoring check

Run the quiz attempt on desktop Chrome, Android Chrome, and iOS Safari before using a monitored assessment with a real class. The site must be HTTPS, students must grant camera and microphone access, and the current `class-live-call` function must be deployed. LiveKit Cloud carries live media and provides TURN relays; media is not recorded. School firewalls can still block the domains or ports needed for WebRTC. Browser code cannot block OS screenshots or another phone's camera; client-side signals are review aids, not guarantees.

- [ ] Student can discard a saved assignment draft before or after an assignment closes and confirm its private file is removed without changing an existing submission.
- [ ] During a monitored assessment, close and reopen the teacher's live view; confirm it reconnects to the same student attempt without another permission prompt, and confirm the student is told the local camera checks continue while the remote view is closed.

## Go/no-go

Start the teacher pilot after the invite flow and the core class, assignment, attendance, and grade workflows pass with test accounts. Keep monitored quizzes out of high-stakes use until the device/network check passes. Record any failed step with the account role, device/browser, and visible error so it can be fixed before expanding the pilot.
