# Quorvia teacher pilot readiness

## Current state

- The web app production build passes locally.
- Dashboard routes and classroom tabs load on demand; the initial shared entry is about 549 KB minified (159 KB gzipped), and the classroom route chunk is about 18 KB minified.
- Core teacher and student workflows are implemented.
- A live Supabase pilot is **not yet verified**. SQL deployment state, invitation email delivery, and camera/microphone behavior must be checked in the target project and on the test devices.

## Before inviting pilot teachers

1. Deploy the current app build to the intended HTTPS site.
   - Open the installed PWA once while online after each deployment so its service worker can activate and replace the previous shell/cache.
2. In Supabase, use `supabase/README.md` as the SQL source of truth. On a new project, apply the numbered SQL files in order. On the existing project, check which steps have already run and apply only missing steps; do not blindly rerun earlier scripts.
3. Confirm these later steps are applied when using their features:
   - Step 26 for student class notifications.
   - Step 41 for live quiz/exam camera and microphone signaling.
   - Steps 42–43 for teacher submission alerts and live notification refresh.
   - Step 44 for locking assignment details after submissions arrive.
   - Step 45 for teacher-controlled student answer reviews.
   - Step 46 after steps 26 and 45 for answer-review notifications.
4. Confirm the `invite-user` Edge Function is deployed. Set its `APP_ORIGIN` secret to the exact HTTPS app origin, and allow the password setup/reset redirect URL in Supabase Auth. Send one invitation to a test teacher and verify the email, password setup, and teacher role before inviting the pilot group.
5. Create one test teacher, one class, and a few test student accounts. Use test data until the pilot passes.

## Pilot workflow

- [ ] Teacher accepts invitation, sets a password, signs in, and remains signed in after refreshing the page.
- [ ] Teacher creates a subject and class; a student creates an account with Student ID and joins using the class code.
- [ ] Teacher posts a class update and assignment; student can read, submit, and see the returned grade.
- [ ] Teacher starts attendance; student can check in by QR and rotating code; teacher can see the attendance record.
- [ ] Teacher publishes a quiz; student grants camera/microphone permission, starts, saves answers, and submits; teacher can view the attempt and grade written answers.
- [ ] Teacher releases answer review after grading; student receives the alert and can review their own answers.
- [ ] Teacher computes and publishes class grades; the student can see the published grade in the class and Reports page.
- [ ] Teacher and student can export their relevant CSV records; sign-out and sign-in work on each account.

## Device and proctoring check

Run the quiz attempt on desktop Chrome, Android Chrome, and iOS Safari before using a monitored assessment with a real class. The site must be HTTPS, and students must grant camera and microphone access. Live media is peer-to-peer and is not recorded. The current configuration has no TURN relay, so restrictive school or mobile networks may prevent the teacher from receiving the live stream. Browser code cannot block OS screenshots or another phone's camera; the watermark and client-side signals are deterrents and review aids, not guarantees.

## Go/no-go

Start the teacher pilot after the invite flow and the core class, assignment, attendance, and grade workflows pass with test accounts. Keep monitored quizzes out of high-stakes use until the device/network check passes. Record any failed step with the account role, device/browser, and visible error so it can be fixed before expanding the pilot.
