# Development progress

- [x] Student People mobile cards now list Student ID, status, and enrolled date as separate full-width rows with aligned label/value columns, preventing headings such as “STUDENT ID / STATUS / ENROLLED” from running together (no SQL change).
- [x] Fixed broken student Attendance/Grades mobile descriptions: their headers now stack descriptions above full-width action rows, removing the narrow flex squeeze and allowing normal readable wrapping (no SQL change).
- [x] Student Attendance and Grades mobile cards now use readable session/status labels and grade breakdown text; check-in and QR actions stack with clear spacing, dates and long values wrap inside cards (no SQL change).
- [x] Teacher Class Reports now switches attendance and published-grade rows to labeled cards below 1050px, avoiding wide horizontal table scrolling on phones/tablets while retaining the wide printable report layout (no SQL change).
- [x] Gradebook now switches from the wide score table to labeled student cards below 1050px, avoiding cramped laptop/tablet columns; calculation inputs, toolbar buttons, and status details have larger readable targets (no SQL change).
- [x] Classroom Stream announcement and comment text now uses readable web/mobile typography, long message and timestamp wrapping, maroon post/topic badges, and a consistent send-comment target (no SQL change).
- [x] Student Overview stat cards now separate the View classes action from its description, preventing collisions; metric labels and descriptions are larger, and the action becomes a full-width touch target on mobile (no SQL change).
- [x] Teacher Overview supporting labels, class names, and activity details now use larger readable type and wrap within cards instead of clipping; mobile retains a compact but legible scale (no SQL change).
- [x] People roster now switches to labeled student cards on narrow tablets, before the desktop columns crowd each other; search and roster typography are clearer on wider web layouts (no SQL change).
- [x] Teacher Subjects now has an iOS-safe 16px mobile search field, a clearer subject count, and taller live-class links; focus within a subject card highlights the active edit/delete/live action area (no SQL change).
- [x] Teacher Overview statistic-card links now expand to 44px on touch devices and have a clear focus ring, making each metric’s route easier to activate without changing the desktop layout (no SQL change).
- [x] Class-section navigation stays visible below the top bar while long classroom sections scroll on laptop/desktop; mobile keeps its existing compact multi-row tab layout (no SQL change).
- [x] Student/teacher assignment pickers now use a consistent maroon selected state and keyboard focus; phone cards have larger tap areas and readable titles, due dates, submission counts, and status badges (no SQL change).
- [x] Teacher Attendance live QR/code cards now show clearer check-in instructions and stronger QR sizing on phones; roster names/status/time are more readable and roster scrolling stays within its card (no SQL change).
- [x] Student attendance history now uses iOS-safe 16px date fields, larger filter actions and legible summary labels; at extra-narrow widths the stats and date filters reflow, while long session names/timestamps wrap inside history cards (no SQL change).
- [x] Student and teacher Calendar agenda links now have larger mobile hit areas, readable event/class/time labels, and pressed feedback; month arrows and Today stay 44px or larger even on narrow phones (no SQL change).
- [x] Student Overview attendance snapshot now shows readable progress/count text, a stronger rate meter, and 44px class/retry actions on mobile; long status and date text wrap inside the card (no SQL change).
- [x] Student Overview grade snapshot now uses more readable mobile labels and returned-work details, preserves a compact two-column summary at narrow widths, and gives class/result links clear focus and 60px+ tap rows (no SQL change).
- [x] Student Overview upcoming-work cards now have phone-sized tap areas, visible keyboard focus, and clear pressed feedback; retry and calendar links meet 44px minimum height on mobile and respect reduced-motion preferences (no SQL change).
- [x] Student and teacher My Classes search and status filters now use 16px text on phones to prevent iOS focus zoom; result count and Clear filters wrap into safe full-width controls on extra-narrow screens (no SQL change).
- [x] Student and teacher sidebar links now share clear maroon hover/tap feedback with reduced-motion support, while preserving existing active-route styling and navigation behavior (no SQL change).
- [x] Shared shadcn small and icon buttons now expand to 44px touch targets on touch devices across student and teacher pages, with a consistent visible maroon keyboard-focus outline; desktop sizing stays compact (no SQL change).
- [x] Teacher Class Reports now uses readable phone typography and 44px print/refresh, tab, filter, and export controls; narrow screens stack the filters and summaries to prevent clipping (no SQL change).
- [x] Quiz and exam controls now retain readable teacher draft actions on phone screens, and question jump controls have larger touch targets with clearer grouping (no SQL change).
- [x] Classroom Materials now separates file download and teacher delete actions into an explicit action row; titles, metadata, and descriptions wrap within each material card, with phone-sized action targets (no SQL change).
- [x] Student and teacher classroom Stream now has readable post/comment typography, larger pin/edit/delete and send targets, and mobile topic chips that wrap cleanly; teacher post forms use mobile-safe inputs and grouped actions (no SQL change).
- [x] Help & Guides cards now use larger mobile typography and clearer spacing; follow-up links are visible full-width touch targets with keyboard focus, and long guide steps wrap safely (no SQL change).
- [x] Student and teacher Profile now has safer safe-area sizing for the photo preview and delete-account dialog, larger photo/security/delete controls, and stronger keyboard focus states; long account details wrap within their cards (no SQL change).
- [x] Shared account menu now follows the maroon theme, exposes its controlled panel to assistive technology, returns focus to the profile trigger on Escape, and constrains its menu/actions for safe-area mobile screens (no SQL change).
- [x] Shared Notifications menu now announces its controlled panel, uses thumb-sized controls, wraps long titles/messages, keeps scrolling within the popup on mobile, and respects reduced-motion preferences across student and teacher workspaces (no SQL change).
- [x] Student Take Exam now emphasizes the one-time code input, sizes refresh/request actions for touch, and improves missed-exam card wrapping and reason fields on narrow phones (no SQL change).
- [x] Student Academic Records now groups export/print actions into responsive touch-sized buttons, makes search and class filters full-width with mobile-safe input sizing, and improves result-card labels and Open class actions on phones (no SQL change).
- [x] Student and teacher Overview cards now emphasize dashboard totals and clear touch targets; teacher class/assessment rows and stat links are easier to read and tap, with an extra-narrow single-column fallback (no SQL change).
- [x] Teacher Subjects now uses explicit Edit and Delete actions on each card, with mobile-sized form fields and grouped buttons; linked live-class actions wrap into readable rows instead of squeezing their labels (no SQL change).
- [x] Student and teacher classroom People roster now reflows to labeled member cards on phones, with search/export/refresh controls grouped cleanly and teacher approval/removal actions sized for touch; student ID, status, and enrollment date remain explicit (no SQL change).
- [x] Teacher Gradebook now labels its data cells for mobile screen readers and reflows the wide grade table into student cards on phones; grade-weight fields and save action also gain touch-friendly sizing and readable wrapping (no SQL change).
- [x] Student and teacher Attendance now uses larger phone-ready session controls and readable roster/card text; teacher report date filters and export actions reflow without clipping, with a narrow-phone stacked fallback for native date inputs (no SQL change).
- [x] Student and teacher Calendar now has larger phone-friendly month controls, visible keyboard focus for date navigation, and a compact agenda card layout that moves event time below the title at very narrow widths (no SQL change).
- [x] Student and teacher Classwork mobile action bars now use compact two-column groupings for assignment management, quiz-card actions, and assignment detail controls; labels can wrap and controls stack only at extra-narrow widths, reducing excess vertical scrolling without hiding actions (no SQL change).
- [x] The mobile workspace drawer now locks background scrolling, moves focus into the drawer, traps keyboard Tab navigation while open, and restores focus to the menu button on close; Escape and route-change closing remain supported (no SQL change).
- [x] Student and teacher My Classes now share a clearer card hierarchy: class identity and metadata wrap safely, Open class remains a compact maroon action, and management/leave actions use consistent touch-sized controls that stay inside the card on phones (no SQL change).
- [x] Shared student and teacher workspace polish standardizes action button height/wrapping, adds visible keyboard focus styles, prevents workspace cards and page children from shrinking past their content, adds restrained hover feedback for class cards, respects reduced-motion preferences, and applies mobile safe-area gutters (no SQL change).
- [x] Teacher Class Reports now constrain filter fields and report headings to their grid on narrow screens, preserve native date-picker sizing on iOS, and keep Export CSV labels and report counts from clipping on small phones (no SQL change).
- [x] Student Overview's Coming up, Attendance, and Grade Snapshot panels now use more readable mobile typography; upcoming work dates move below the item title on phones, and grade summary cards reflow into two columns with a full-width recent result (no SQL change).
- [x] Student and teacher Profile now has a direct account-security card; Settings provides a back link, clearer password feedback, and 16px minimum mobile inputs to prevent iOS focus zoom (no SQL change).
- [x] Student and teacher My Classes search now reports filtered results against the total and offers a visible Clear filters action; tablet controls stack without overflowing, and teacher class-card management actions use readable two-column mobile controls (no SQL change).
- [x] Student Overview now provides direct links to My Classes, Take Exam, Calendar, and Academic Records; class-count load errors have an in-place retry, and teacher dashboard mobile labels and row text have been enlarged for readability (no SQL change).
- [x] Student and teacher classroom tabs now show a compact three-column mobile grid so all sections are visible without horizontal hunting; icons are hidden at mobile widths to protect labels, and the section kicker follows the selected tab (no SQL change).
- [x] Shared student, teacher, and admin workspace navigation now includes page-specific breadcrumbs, a home link, the branded app icon, keyboard skip-to-content support, Escape-to-close mobile navigation, iOS safe-area spacing, and larger touch targets (no SQL change).
- [x] Teacher Subjects now includes an accessible, mobile-friendly search across subject names, codes, and descriptions, with a clear action and a dedicated no-match state (no SQL change).
- [x] Student and teacher Calendar now offers a manual retry after schedule data fails to load; the action reruns the scoped calendar query and uses a stacked error layout on narrow screens (no SQL change).
- [x] Student and teacher Classwork assignment and quiz/exam panels now provide an in-place retry action when list or supporting-data requests fail; retry progress is visible and the error action stacks cleanly on narrow mobile screens (no SQL change).
- [x] Student and teacher class Attendance has an in-place session refresh with progress feedback; students can refresh their attendance history and export remains disabled during the query, while a failed history refresh offers retry and preserves previously loaded rows (no SQL change).
- [x] Student and teacher class Grades now offer a responsive in-place refresh control with progress feedback; a failed first load shows a clear retry state instead of implying that no grade data exists, and switching class IDs cannot show the previous class's grade snapshot (no SQL change).
- [x] Student and teacher Class Stream marks the active topic correctly, exposes topic selection as accessible pressed-state controls, announces filtered counts, and ignores whitespace-only searches when deciding whether Clear filters is needed (no SQL change).
- [x] Student and teacher class People panels now have an in-place refresh action with progress feedback, accessible member search, and a Clear search action when no rows match (no SQL change).
- [x] Student Take Exam now distinguishes students with no enrolled classes from students with no missed exams, provides a direct My Classes action, and refreshes exam/request data in place while retaining the last exam snapshot after a query failure (no SQL change).
- [x] Teacher My Classes now opens class creation in a responsive, accessible modal so the form no longer pushes every class card down the page; mobile header actions remain reachable and subject setup links are available in the dialog (no SQL change).
- [x] Teacher Class Reports keeps same-filter attendance and grade rows visible during a refresh and after a failed request; changing the class, date range, or report type clears old-scope rows so records are never mislabeled (no SQL change).
- [x] Student dashboard upcoming work now exposes an immediate, accessible retry action after initial or background load failures, keeps loaded items visible during recovery, and disables the action while a retry is active (no SQL change).

- [x] Student and teacher Class Stream can search post titles and messages alongside topic filtering; notification links clear stale filters and no-match states offer one-tap recovery (no SQL change).

- [x] Student and teacher Settings shows live password length and confirmation-match guidance before form submission (no SQL change).

- [x] Profile photo guidance and upload confirmation report WebP or JPEG correctly, including iOS/browser fallback encoding (no SQL change).
- [x] The account-deletion password confirmation has an accessible show/hide control for students and teachers (no SQL change).

- [x] Student Academic Records shows the current filtered result count and offers one-tap Clear filters for its search and class selection (no SQL change).

- [x] Assignment search now gives students and teachers an explicit no-match message and one-tap Clear search action that restores the first available assignment (no SQL change).

- [x] Student and teacher My Classes supports combined name/subject search and status filtering (Active/Inactive for students; Active/Archived for teachers), with matching counts and mobile-stacked controls (no SQL change).

- [x] Student and teacher assignment and quiz/exam lists support title/instructions search with a live result count; assessment search is hidden during an active student attempt, and notification deep links clear stale search filters (no SQL change).

- [x] Student and teacher calendars can filter the month and day agenda to one class or all classes; event markers, agenda rows, and item counts follow the selected class (no SQL change).
- [x] Selecting an adjacent-month day in the calendar opens that month and preserves the selected date, so its agenda matches the displayed month (no SQL change).

- [x] Student dashboard grade and attendance summaries provide an immediate retry action after load failures and keep the last successful snapshot visible when a refresh fails; Academic Records has a retry control and a compact mobile layout (no SQL change).
- [x] Teacher dashboard has an immediate retry action for failed data loads; retry runs quietly without replacing the dashboard with its initial skeleton (no SQL change).
- [x] Student and teacher class workspaces preserve URL deep-link parameters while switching tabs and offer a narrow-screen retry action when class data fails to load (no SQL change).
- [x] Shared class discovery and teacher Subject Library expose in-page retry controls for load failures; retries keep existing rows visible while the request runs (no SQL change).

- [x] Teachers can export the currently filtered question bank to UTF-8 CSV, including choice keys, grading settings, explanations, point values, and topics; spreadsheet formula-like values are escaped (no SQL change).

- [x] Teacher Class Reports supports a print-ready landscape PDF view and a one-tap filter reset for attendance and published-grade reports (no SQL change).
- [x] Teacher Class Reports header actions reflow into full-width, equal mobile buttons with a narrow-screen stacked fallback so Print/Save PDF and Refresh do not collide with the heading or each other (no SQL change).
- [x] Teacher Class Reports tabs support arrow-key, Home, and End navigation with correct tab/panel semantics for keyboard and assistive-technology users (no SQL change).
- [x] Teacher Class Reports refresh indicator remains active until the selected class list and report data requests finish, instead of stopping on a fixed timer (no SQL change).
- [x] Teacher Class Reports quietly refreshes the owned class selector when class details change through Realtime; SQL step 88 is required (manual refresh remains available).
- [x] Teacher attendance and grade report rows become labeled cards on narrow mobile screens, while desktop/tablet and print layouts retain their report tables (no SQL change).
- [x] Teacher dashboard upcoming assessments open the matching quiz or exam in the classwork list and scroll it into view (no SQL change).
- [x] Teacher dashboard shows the next published assignments by due date and opens the matching assignment in Classwork (no SQL change).
- [x] Teacher dashboard marks future-release assignments as scheduled and shows both opening and due dates to distinguish them from currently available work (no SQL change).
- [x] Teacher assignment list shows the scheduled release time as well as the due time for published work that has not opened yet (no SQL change).
- [x] Calendar Realtime refreshes are scoped to the user's visible class IDs; student submission and attempt events are further scoped to the currently displayed month's assignment/quiz IDs (no SQL change; existing Realtime publication is required).
- [x] Open calendars refresh when a teacher's owned class or a student's enrolled class details change, so class additions and renamed class labels appear without revisiting the page (student detail updates require SQL step 88).
- [x] Calendar refreshes quietly when an Android/iOS browser or installed PWA returns to the foreground, recovering schedule events missed while suspended (no SQL change).
- [x] SQL step 37 copies legacy subjects deterministically when names or codes differ only by case, avoiding collisions with the new per-teacher case-insensitive unique indexes.
- [x] Teacher subject form explains duplicate case-insensitive subject names and codes in plain language instead of showing raw database unique-index errors (SQL step 37; no migration change).
- [x] Teacher dashboard upcoming quizzes and exams label assessments as **Open now** or show their future opening date, alongside the closing date (no SQL change).
- [x] Teacher dashboard review queue lists each assignment or quiz/exam with its pending grading count and opens the matching classwork item directly; assignment links select the **To grade** filter and open archived work in the archived view (no SQL change).
- [x] Pending quiz/exam review links open archived assessments in the archived list and jump to the oldest attempt needing a grade (no SQL change).
- [x] Teacher quiz Classwork refreshes for quiz/attempt and missed-exam-request changes in the current class, avoiding refreshes for attempts in unrelated classes (no SQL change; Realtime publication is required).
- [x] Teacher dashboard refreshes upcoming assignments and review counts after assignment changes, and scopes submission/attempt Realtime refreshes to the teacher's own classwork IDs (no SQL change; Realtime publication is required).
- [x] Teacher dashboard applies its summary, upcoming work, and grading queue as one complete snapshot so a failed grading query cannot leave newer counts beside stale review items (no SQL change).
- [x] Teacher dashboard keeps the grading workflow visible when the queue is empty and explains that new work will appear there; it does not show the empty state after a failed refresh (no SQL change).

- [x] Teachers can share a ready-to-send class invitation from the class card. Supported mobile browsers open the system share sheet; other browsers copy the invite text and class URL (no SQL change).
- [x] Teacher subject library refreshes its class counts and live-class links when owned subjects/classes change in another tab, and quietly catches up when returning to the page (Realtime needs SQL steps 88–89).
- [x] Teachers can export the enrolled class roster with Student IDs and enrollment dates as an Excel-friendly CSV; formula-like cell values are escaped (no SQL change).
- [x] Stream post composer labels future-dated posts as **Schedule post** / **Save schedule**, and immediate posts as **Publish post** / **Save changes** so the action matches the selected publish time.
- [x] Student Stream can refresh at the scheduled announcement time using a permission-checked RPC that returns only the next release timestamp; one-minute polling discovers posts scheduled while the page is open (SQL step 90; Realtime and focus refresh remain fallbacks).

## Current teacher pilot flow

The active workflow is teacher-owned: a teacher creates subjects and classes, shares a class code, reviews student requests, then publishes classwork and assessments, tracks attendance, and computes grades when ready. The system owner handles teacher invitations and account administration; school-wide academic-year and semester setup is not required for this workflow.

- [x] Teachers can upload and preview compressed profile pictures up to 25 MB; iOS browsers can upload JPEG when WebP encoding is unavailable (SQL steps 56–57).
- [x] Profile-picture updates are limited to once every 15 days; account deletion removes stored avatar files after the updated `delete-account` function is deployed.
- [x] Teacher classwork and quiz/exam authoring use responsive modal flows for mobile and desktop.
- [x] Teacher reports include date-filtered attendance and class-scoped published grade snapshots with CSV export (SQL step 58).
- [x] Teacher attendance reports refresh immediately when a session is finalized, with quiet polling and focus refresh retained as fallbacks (SQL step 72).
- [x] Open teacher reports quietly recheck attendance and published-grade data every 30 seconds and when the tab regains focus; current rows remain visible during refresh (no SQL change).
- [ ] Apply SQL step 58 in Supabase before using the published-grade report.
- [x] Student text and link assignment responses save privately as drafts and are cleared after successful submission (SQL step 59).
- [ ] Apply SQL step 59 in Supabase to enable private assignment drafts.
- [x] Students can keep uploaded assignment files in their private drafts; file access is limited to the student until submission (SQL step 60).
- [ ] Apply SQL step 60 after step 59 and redeploy `delete-account` to enable private file drafts and cleanup.
- [x] Student calendar hides submitted assignments and assessments with no attempts remaining; each remaining item opens its matching classwork entry (no SQL change).
- [x] Assignment release times are checked both before student submission and by a database trigger; students may prepare drafts before release (SQL step 61).
- [ ] Apply SQL step 61 in Supabase to enforce scheduled assignment release times.
- [ ] Apply SQL step 62 in Supabase after steps 11, 26, and 61 to enable teacher assignment drafts and server-side unpublished-submission protection.
- [ ] Apply SQL step 63 after step 45 to enable explanations in released quiz/exam answer reviews.
- [ ] Apply SQL step 64 after steps 26 and 62 to notify students when published assignments change or reopen; realtime refresh also requires step 43.
- [ ] Apply SQL step 65 after steps 11 and 26 to catch up scheduled-assignment alerts when the student feed loads after the opening time.
- [ ] Apply SQL step 66 after steps 19 and 26 to deliver attendance results to students when their teacher ends a session; realtime also requires step 43.
- [x] Scheduled quiz/exam alerts are withheld until their open time and caught up when a student notification feed loads (SQL step 67).
- [ ] Apply SQL step 67 after steps 26, 64, and 65 to enable scheduled quiz/exam alert timing; realtime delivery also needs step 43.
- [x] Open teacher and student calendars refresh when classwork or enrollment changes arrive (SQL step 68; focus refresh is a fallback).
- [ ] Apply SQL step 68 after steps 43 and 47 to publish assignment/quiz schedule changes for Realtime calendar refresh.
- [x] Student Calendar and Coming up show assignment release dates as Opens and deadlines as Due; calendar events open the exact assignment (no SQL change).
- [x] Assignment submissions now stop early with a clear unavailable or late-policy message; the student list labels rejected-late work as closed (SQL step 61 remains the server-side enforcement).
- [x] “Text, link, or file” assignments validate that at least one response is present before uploading a file or submitting (no SQL change).
- [x] Production bundling separates shared React, Supabase, Router, and icon dependencies so app code and vendor caches can update independently; no output chunk exceeds 500 KB.
- [x] Student Coming up refreshes at assignment and assessment schedule transitions and when the browser tab regains focus (no SQL change).
- [x] Student Coming up refreshes when a classwork notification is inserted and when the student's assignment or assessment status changes in realtime (SQL steps 43 and 55).
- [x] Landing, login, and student signup pages use pointer tilt, layered card motion, and ambient 3D rings, with reduced-motion and touch-friendly behavior.
- [x] Student dashboard lists recent returned assignment scores and opens the exact returned submission; return notifications refresh the list in realtime (uses existing SQL step 43 and return notifications from step 51).
- [ ] Pilot verification with real Supabase accounts and Android/iOS devices is pending; see `TEACHER_PILOT_READINESS.md` for the current checklist.
- [x] Added a read-only Supabase preflight query for later pilot SQL objects and Realtime publication entries (SQL helper step 77); it reports missing setup without changing the project.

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
- [x] Super admins have a dedicated audit-log page with actor names, action filters, search, expandable event details, and paginated loading.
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
- [x] Phase 4: assignment grading shows every currently enrolled student, missing submissions, submissions needing a grade, and per-assignment submission progress.
- [x] Phase 4: teachers can close assignments to new work and reopen them later without deleting submissions or grades; students retain access to their previous submitted results.
- [x] Phase 4: teachers can export a full assignment roster CSV with missing/submitted/returned status, scores, late flags, and feedback (no SQL change).
- [x] Phase 4: teachers can correct published assignment details before the first submission; database protection locks scoring/submission rules after work arrives (SQL step 44).
- [x] Phase 4: reusable multiple-choice question bank, timed quiz publishing, attempt limits, and server-side scoring.
- [x] Phase 4: objective timed examination activities use the same controlled quiz attempt and scoring flow.
- [x] Phase 4: written-response questions and teacher grading for mixed objective/written quizzes and exams.
- [x] Phase 4: true/false question authoring, validation, autosave, and secure scoring.
- [x] Phase 4: teachers can set the default question order before publishing timed assessments.
- [x] Phase 4: teachers can search and filter the class question bank by prompt, topic, and question type, see selected question totals, and select from filtered results while preserving the full ordered assessment.
- [x] Phase 4: teachers can atomically create, edit, publish, or discard timed assessment drafts; drafts remain hidden from students until published (SQL step 32).
- [x] Phase 4: students see answered-question progress and can review unanswered items before manually submitting a timed assessment.
- [x] Phase 4: students can jump directly between assessment questions with accessible question navigation that marks answered items (no SQL change).
- [x] Phase 4: each answered assessment question shows its save state so students can see if an answer is saved, pending, or needs retrying.
- [x] Phase 4: teachers can opt short-answer questions into case-insensitive exact-match grading; all other written responses remain teacher-graded (SQL step 33).
- [x] Phase 4: teachers can create multiple-select questions; student selections autosave and restore, with private answer keys and server-side exact-set scoring (SQL step 34).
- [x] Phase 4: teachers can create numeric-response questions with an optional tolerance; accepted values stay private and scoring is server-side (SQL step 35).
- [ ] Phase 4 remaining: additional question types; continue refining assessment authoring.
- [x] Phase 5 started: server-side exam answer autosave, response restoration on resume, and deterministic question order randomization.
- [x] Phase 5: database guards lock published quiz/exam settings and question lists while preserving student attempt history (SQL step 17).
- [x] Phase 5: timed-out attempts retain autosaved scores and written answers for grading, and finalize automatically when a class is opened (SQL step 18).
- [x] Phase 5: source question prompts, options, and answer keys cannot be changed after a linked assessment is published or has attempt history (SQL step 28).
- [x] Phase 5: the attempt question RPC rejects expired attempts so timed assessment content cannot be retrieved after the server deadline (SQL step 29).
- [x] Phase 5: monitored quizzes/exams request camera and microphone access, provide a live teacher view, and flag face/eye/head-direction estimates (SQL step 41).
- [ ] Phase 5 remaining: apply SQL step 41, add TURN for restrictive networks, and verify camera/microphone flows with student and teacher accounts on Android/iOS/web.
- [x] Phase 6 started: timed attendance sessions with rotating check-in codes, QR check-in links, enrollment checks, rate limits, and teacher attendance views (SQL step 19).
- [x] Phase 6: completed-session present/absent reports, date filtering, summary totals, and CSV export (SQL step 20).
- [x] Teacher attendance roster refreshes immediately as students check in, with slower polling retained as a fallback (SQL step 70).
- [ ] Apply SQL step 70 after step 19 to enable secured attendance roster Realtime.
- [x] Open student and teacher Attendance tabs refresh immediately when a session starts or closes; student access exposes only minimal session metadata (SQL step 72).
- [ ] Apply SQL step 72 after steps 19, 37, and 70 to enable attendance session Realtime.
- [x] Phase 6: teacher and super-admin attendance summaries by configured grading period, with session totals, present/absent totals, and attendance rate (SQL step 27).
- [x] Phase 6: students can filter and export private class attendance history, including absences only after joining the class (SQL step 30).
- [x] Phase 6: student dashboard summarizes attendance across currently enrolled classes, with present/absent totals, rate, and latest session (SQL step 31).
- [x] Student dashboard grade and attendance snapshots refresh when grade-release or attendance-result notifications arrive (SQL steps 26, 43, and 66).
- [x] Open student class attendance history refreshes when the teacher finalizes a session (SQL steps 43 and 66).
- [ ] Phase 6 remaining: broader reporting refinements.
- [x] Phase 7 started: class-wide weighted assignment/assessment gradebook, school grade-band calculations, and private teacher-published grade snapshots (SQL step 21).
- [x] Phase 7: assign work to academic grading periods and calculate, publish, and view period-specific grades; retain an all-period gradebook view (SQL step 22).
- [ ] Phase 7 remaining: additional calculation rules and broader grade publishing controls.
- [x] Phase 7: teachers see a release summary of student count, grades ready, pending work, grading period, and weighting before publishing.
- [x] Phase 7: gradebook, calculations, and grade publishing.
- [x] Super-admin workspace with a dedicated overview, role-based navigation, and direct links to academic setup, classes/enrollment, user access, and grading policy.
- [x] Super-admin sidebar destinations open separate pages for academic setup, classes/enrollment, user accounts, school policy, profile, and settings.
- [x] User accounts has a landing page and separate directories for teachers, students, super admins, plus a dedicated teacher invitations page.
- [x] Super admins can create classes and assign active teachers through an audited database function (SQL step 23).
- [x] Phase 8 started: student and teacher calendar with monthly deadlines plus a student dashboard preview of the next 30 days.
- [x] Phase 8: private student academic records across classes and grading periods (SQL step 24).
- [x] Phase 8: student dashboard shows the latest published overall grade by class, a class-average snapshot, passing totals, and direct links to each class result.
- [x] Phase 8: students can view a grading-period grade trend for a selected class when at least two period grades are published.
- [x] Phase 8: students can print the currently filtered academic records or save them as PDF, alongside CSV export.
- [ ] Phase 8 remaining: broader student portal refinements.
- [x] Phase 9 started: teachers have a cross-class attendance report with date filters, status summaries, and CSV export (uses SQL step 20).
- [x] Teacher attendance reports can filter records by present/absent status or student name/ID; CSV export follows the active filters (no SQL change).
- [x] Teacher published-grade reports can filter passing results and search by student name/ID; grade CSV export follows the active filters (no SQL change).
- [x] Phase 9: active super admins can review attendance records across school classes (SQL step 25).
- [x] Phase 9: students receive in-app alerts for class posts, assignments, quizzes/exams, and published grades (SQL step 26).
- [x] Phase 9 hardening: notification read access is limited to the owning account, scheduled assignments do not alert early, and notification load failures have a retry state.
- [x] Phase 9: teachers are notified when students submit assignment work or complete a quiz/exam, and submission alerts open the classwork page (SQL step 42).
- [x] Phase 9: unread notification counts and menus update through Supabase Realtime, with periodic refresh as a fallback (SQL step 43).
- [ ] Phase 9 remaining: apply SQL steps 26, 42, and 43 and verify student and teacher notifications in the connected Supabase project.
- [x] Teacher pilot preflight and end-to-end acceptance checklist documented in `TEACHER_PILOT_READINESS.md`; live Supabase and device verification remains pending.
- [x] Dashboard routes and class tabs load on demand to reduce the initial mobile class-page download; the class route chunk is about 18 KB minified (no SQL change).
- [x] PWA service-worker cache version bumped so installed clients replace the previous app shell and old hashed bundles after deployment.
- [x] App-level recovery boundary provides a mobile-friendly reload action if a route or lazy-loaded screen fails (no SQL change).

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
- [x] Teachers can close and reopen published quizzes/exams; closed assessments stop accepting new attempts while existing submissions and results remain available.
- [x] Quiz/exam teacher view includes enrolled students who have not started and exports the assessment roster with attempt status and latest score (no SQL change).
- [x] Written-response questions, teacher scoring, and feedback on quiz/exam attempts (SQL step 13).
- [ ] Additional assessment question types and authoring improvements (Phase 4; true/false is implemented).






- [x] Teachers can review each submitted multiple-choice, true/false, multiple-select, and numeric response with correctness, points, and the correct answer; written answers remain teacher-graded.
- [x] Teachers can duplicate a saved question bank entry to make a fresh editable variant without changing questions used by existing assessments (no SQL change).
- [x] Teachers can copy a question bank entry into another class they own; the copy is independent and starts under General so class-specific topics are never mismatched (no SQL change).
- [x] Teacher subject deletion uses an in-app mobile-friendly confirmation and explains that linked classes and records remain (no SQL change).
- [x] Discarding an unpublished quiz or exam draft requires a clear in-app confirmation before permanent removal (no SQL change).
- [x] Closing/reopening assessments and releasing/hiding student answer reviews use in-app confirmations that explain their effect (no SQL change).
- [x] Discarding an unpublished assignment draft uses a named in-app confirmation before permanent deletion (no SQL change).
- [x] Closing or reopening a published assignment uses an in-app confirmation that explains submission and due-date effects (no SQL change).
- [x] Students confirm before deleting a saved assignment response draft and its private uploaded file (no SQL change).
- [x] Assignment grading roster filters students by work needing grading, returned work, and missing submissions (no SQL change).
- [x] Student assignment list shows submitted, returned, saved-draft, scheduled, overdue, and open statuses (no SQL change).
- [x] Student dashboard upcoming work hides submitted assignments and assessments with no attempts remaining; each item deep-links to its matching classwork entry (no SQL change).
- [x] Teachers can release or hide completed quiz/exam answer reviews; students can see correct answers only for their own attempts after release (SQL step 45).
- [x] Students receive an in-app assessment alert when quiz/exam answer reviews are released (SQL step 46).
- [x] Assignment and assessment notifications open classwork; answer-review alerts scroll to the quiz/exam area (no SQL change).
- [x] Published-grade notifications open the matching class Grades tab (no SQL change).
- [x] Teacher assignment and assessment submission notifications scroll to the matching grading panel (no SQL change).
- [x] Teacher submission alerts select and scroll to the exact assignment submission or quiz attempt when available (no SQL change).
- [x] Assignment authoring no longer asks teachers to choose a grading period; assignments contribute to the teacher-triggered class grade calculation (no SQL change).
- [x] Teacher gradebook CSV includes pending/graded counts and compares current draft results against each student's published snapshot (no SQL change).
- [x] Teacher first-use dashboard guides new teachers through adding a subject, creating a class, and sharing the enrollment code; mobile actions stack cleanly (no SQL change).
- [x] Teacher subject library offers a responsive next-step link to class creation after the first subject is saved, and loading labels render cleanly.
- [x] Teachers can edit a class name, section, room, subject, and future-enrollment approval rule from a responsive dialog; subject choices are teacher-owned and class updates are ownership-scoped. Enrolled students receive live class and subject-name refreshes after applying SQL steps 88–89.
- [x] Assigned teachers can archive and reopen their classes through the audited class-status RPC; student access and code joins follow the archived status (existing SQL step 37).
- [x] Regenerating a class enrollment code requires confirmation; students already enrolled retain access, and the prior code is replaced (existing SQL step 37).
- [x] Teachers can approve or decline pending student enrollment requests from the class People tab; requests show Student ID and adapt to narrow screens.
- [x] Assigned teachers can remove an enrolled student from their class; the action preserves the account/work, is audited, and notifies the student (SQL step 73).
- [ ] Apply SQL step 73 after steps 6, 26, and 37 to enable teacher roster removals.
- [x] Student My Classes retains a private status entry after leaving or being removed and explains how to request access again (SQL step 74).
- [x] Students with no active classes see the enrollment steps and a direct class-code action from the empty state, with mobile-friendly layout (no SQL change).
- [x] Student and teacher class lists can be searched by class name, subject, section, or room; no-results states provide a one-tap Clear search action (no SQL change).
- [x] Class-code enrollment maps invalid, inactive, and expired-session errors to student guidance; malformed RPC results keep the join dialog and entered code intact (no SQL change).
- [ ] Apply SQL step 74 after steps 6, 48, and 73 to enable removed-enrollment status history.
- [x] Open student class grade views and Academic Records refresh published grades from Realtime, with a quiet foreground refresh fallback (SQL step 75).
- [ ] Apply SQL step 75 after steps 21, 22, and 36 to enable private student grade Realtime access.
- [x] Teacher class gradebooks and Reports refresh published-grade snapshots from Realtime (SQL step 76).
- [ ] Apply SQL step 76 after steps 21, 22, and 36 to enable teacher grade Realtime access for owned classes.
- [x] Teacher dashboard quietly refreshes its summary when returning to the foreground to recover changes missed while suspended (no SQL change).
- [x] Teacher dashboard surfaces the next flow action for an active empty class (share/join requests) and for a class with students but no classwork (publish a first activity); it hides the prompt when a review queue needs attention.
- [x] Teacher dashboard determines whether classwork is available from its published and archived state, so private drafts do not hide the next-step prompt (no SQL change).
- [x] Student classes page refreshes on reviewed enrollment changes and routes enrollment decision notifications back to classes; SQL step 47 sends approval/decline alerts and enables enrollment realtime.
- [x] Students can review pending and declined class enrollment requests from My Classes; SQL step 48 returns only the signed-in student's request statuses.
- [x] Teacher class People tab refreshes its roster and join-request queue from Realtime when class enrollments change (requires SQL step 47).
- [x] Students can cancel a pending class enrollment request; the existing audited leave-enrollment RPC preserves the enrollment history (no SQL change).
- [x] Students can resubmit a declined enrollment request with its class code; repeated approval/decline cycles get distinct notification keys (SQL step 49).
- [x] Teachers receive an in-app alert for each new or resubmitted enrollment request; opening it selects the class People tab (SQL step 50).
- [x] Students receive an assignment-return notification that opens the exact graded submission; pilot setup documentation now includes SQL steps 47–51.
- [x] Classwork reloads the exact assignment submission when its notification is opened from an already-mounted class tab, including switching between multiple alerts.
- [x] Quiz submission and answer-review notifications refresh an already-mounted classwork panel before navigating to the matching quiz or attempt.
- [x] Starting attendance notifies enrolled students and opens the class Attendance tab from the alert (SQL step 52).
- [x] Teacher dashboard groups pending enrollment requests by class and opens the correct People review queue directly.
- [x] Published assignment, quiz, and grade notifications refresh their destination panels when opened from an already-mounted class view.
- [x] Teacher dashboard updates pending-request counts and class queues from Realtime enrollment changes without reloading its loading skeleton (requires SQL step 47).
- [x] Attendance-open alerts use a dedicated Attendance label in the notification list.
- [x] Newly shared class materials notify enrolled students and the alert refreshes and scrolls to the exact material in Classwork (SQL step 53).
- [x] Open classwork views refresh shared files and links from class-scoped Realtime events (SQL step 54).
- [x] Open teacher assignment and quiz grading panels refresh when a student submission notification arrives (uses existing SQL steps 42–43).
- [x] Open teacher Gradebooks refresh draft calculations when assignment submissions or quiz attempts change (SQL step 55).
- [x] Teacher dashboard refreshes join-request and pending-grading summaries from enrollment and grading Realtime events without replacing the dashboard with its loading skeleton (SQL steps 47 and 55).
- [x] Student scheduled-alert catch-up runs when the notification feed loads, opens, or returns to the foreground; the minute refresh runs only while the feed is open, avoiding hidden background polling (SQL steps 65, 67, and 80; no SQL change).
- [x] Teacher request alerts are automatically marked read when enrollment or missed-exam requests are resolved (SQL steps 86–87); added both steps to the pilot setup and verification checklist.
- [x] Notification history can load older alerts in stable pages while realtime updates continue at the top of the feed (no SQL change).
- [x] “Read all” marks every unread notification owned by the current user, including alerts outside the visible history page (uses the existing notification RLS policy; no SQL change).
- [x] Expanded the Terms and Data Privacy Policy pages with Quorvia’s current assessment/live-class media handling, account and deletion flows, user-request guidance, Philippine privacy resources, and in-page navigation; landing page now lists the current unique features and credits ArkByte Technologies.

- [x] Class creation now translates invalid/foreign subject references, teacher permission changes, and enrollment-code conflicts into clear guidance instead of exposing database errors; unexpected failures use a connection-focused message.
- [x] Student class join retries and cancellation failures now show actionable, plain-language messages while preserving the entered class code when a join fails.
- [x] Class code regeneration, student leave, and teacher class deletion now explain permission and stale-state failures without surfacing raw database exceptions.
- [x] Class list and student request-history refresh failures now preserve clear, actionable messages without exposing backend responses; missing history setup identifies SQL steps 48 and 74.
- [x] Teacher subject loading, save, and delete failures now provide plain-language recovery guidance; failed saves preserve the teacher's entered subject details.
- [x] Publishing and discarding assignment drafts now verify a row changed; if another tab already handled the draft, Classwork refreshes instead of reporting a false success.
- [x] Editing an assignment verifies that the class-owned row still exists and is editable; stale edits keep the form open and ask the teacher to refresh instead of reporting a false save.
- [x] Quiz/exam creation now keeps a saved draft available when publishing fails, verifies the publish changed the draft, and gives actionable messages for stale or permission failures.
- [x] Opening and discarding quiz/exam drafts now avoids raw backend errors; discard verifies a row changed and refreshes cleanly when another tab already handled it.
- [x] Teacher written-response grading translates permission, stale-response, and score-validation failures into clear next steps while leaving the entered grade and feedback available for retry.
- [x] Assessment draft publishing and close/reopen actions verify their conditional updates, while answer-review release maps setup, authorization, and grading prerequisites into clear guidance.
- [x] Student quiz answer-save and submit failures now explain whether work is saved or still pending, preserve pending local answers, and give safe retry guidance without exposing backend errors.
- [x] Exam recovery code redemption and teacher issuance/review now explain invalid, expired, stale, permission, or connection failures without exposing SQL text; unsuccessful redemption keeps the entered code available.
- [x] Student Take Exam requests preserve the typed reason on failure and distinguish enrollment, validation, duplicate/stale-request, and setup problems; code redemption explains expired or unavailable approvals without raw backend errors.
- [x] Gradebook loading, weight saving, and grade publication now provide role-aware guidance for permission, setup, validation, and no-publishable-results cases while keeping entered weights available for retry.
- [x] Attendance refreshes preserve the last successful session/report data on failure; start, check-in, QR, and end-session actions now explain permission, setup, session, and connection issues without raw backend text.
- [x] Class People tab disables approval actions until enrollment identifiers load and gives clear setup, stale-request, permission, and retry messages for review and student removal.
- [x] Assignment grade return explains permission, missing setup, stale submissions, and score limits while preserving teacher input; close/reopen verifies the assignment row still has the expected state.
- [x] Student assignment draft, file upload, and final submit failures now distinguish saved drafts from submitted work and keep retry guidance clear without exposing backend errors.
- [x] Assignment draft file recovery preserves the previous saved file and avoids falsely attributing storage/network failures to missing SQL setup; students are told when to reselect a file.
- [x] Class Stream post edits, deletes, and pin changes now compare the post's `updated_at` value so stale tabs refresh instead of overwriting or removing newer content.
- [x] Stream comments and class topics now give clear permission, duplicate-topic, validation, and retry feedback while retaining the user's typed content on failure.

- [x] Teachers can edit question-bank entries they authored; published assessments and attempt history remain protected by the existing database lock.

- [x] Teachers can duplicate an assignment to reuse its instructions and grading settings; the copy receives fresh opening and due dates and must be reviewed before publishing.

- [x] Teachers can save assignments privately as drafts, edit and discard drafts, then publish them to enrolled students; database guards reject submissions against unpublished drafts (SQL step 62).

- [x] Teacher classwork separates saved assignment drafts from published and archived lists; switching views keeps the correct assignment selected and adjusts cleanly on mobile.
- [x] Student assignment details show a closed state after a no-late-work deadline instead of an unusable submit form; saved draft content remains private (no SQL change).
- [x] Classwork recalculates scheduled and overdue assignment states at the exact release/deadline transition and refreshes when the tab becomes visible again (no SQL change).
- [x] Published assignment edits and reopen events notify enrolled students and refresh their open classwork view (SQL step 64).
- [x] Open classwork refreshes published assignments and returned grades for students, and new submissions for teachers, from class-scoped Realtime notifications without a loading skeleton (SQL steps 42 and 43). Classwork also refreshes quietly on tab focus/visibility to recover missed events.
- [x] Student notification feeds catch up alerts for scheduled assignments after their release time; no alert is generated early (SQL step 65).
- [x] When a teacher ends attendance, enrolled students receive private present/absent alerts that open the class Attendance tab (SQL step 66).
- [x] Attendance-result alerts exclude students who enrolled after the session began (SQL step 69).
- [ ] Apply SQL step 69 after steps 19, 26, and 66 to enforce the enrollment-time cutoff in Supabase.
- [x] Attendance check-in rejects students who enrolled after the session began, matching their history and result notifications (SQL step 71).
- [ ] Apply SQL step 71 after steps 19 and 37 to enforce the enrollment-time check-in cutoff in Supabase.
- [x] Scheduled quizzes and exams do not send early alerts; students who open notifications after release receive a catch-up alert (SQL step 67).
- [x] Open calendars refresh without a loading skeleton when class assignments, quizzes, or enrollments change (SQL step 68).
- [x] Student calendars also remove submitted assignments and exhausted assessments in realtime (SQL step 55).
- [x] Released student assessment reviews show authored question explanations alongside their answers and scores; the server RPC exposes them only after teacher release (SQL step 63).
- [x] Students can discard a private assignment response draft and remove its private uploaded file without affecting submitted work (no SQL change).
- [x] Added class-scoped live video rooms: assigned teachers start/end, active enrolled students receive in-app alerts and join, and calls include room chat, reactions, hand raising, camera/mic, and screen sharing (SQL step 78 plus LiveKit Cloud configuration required).
- [ ] Apply SQL step 78 and configure/deploy the `class-live-call` Edge Function with LiveKit Cloud secrets before enabling live calls in production.
- [x] Three persistent assessment flags now lock the attempt without submitting it, preserve saved answers, notify the assigned teacher, and allow a one-use continuation code (SQL step 79).
- [x] Students have a **Take Exam** page to request a missed closed exam and redeem a teacher-issued one-use code; teachers review requests from the class quiz/exam list (SQL step 79).
- [ ] Apply SQL step 79 after steps 6, 12, 13, 18, 26, 34, 37, 41, and 43, then deploy the updated web app before pilot use.
- [x] Expanded the read-only teacher pilot preflight (step 77) to report whether live-class and exam-recovery tables, RLS, RPCs, triggers, and Realtime publication entries are ready.
- [x] Live-class UI now extracts the Edge Function response and explains common 404/401/403/503/502 setup failures; the function validates LiveKit URL configuration and returns a safe diagnostic for unexpected server errors.
- [x] Exam recovery codes are bound to their target attempt before redemption, and the same secure code path now supports quiz lockouts as well as exam lockouts (updated SQL step 79).
- [x] The student Take Exam page refreshes pending requests and attempts from Realtime and when returning to the page, without replacing its loading state.
- [ ] Reapply updated SQL step 79 (now uses `redeem_quiz_access_code(text, uuid)`) and deploy the updated `class-live-call` Edge Function with the correct production `APP_ORIGIN` and LiveKit credentials.
- [x] Student People cards use explicit mobile labels and full-width values for student ID, enrollment status, and date; fixed the header online dot spacing so it stays separate from its text.
- [x] Teacher People cards share the stacked mobile roster layout; teacher Attendance date filters stack at phone widths to prevent iOS date input overlap; teacher My Classes Open class actions now stay compact and aligned.
- [x] Student and teacher roster metadata and attendance check-in rows use mobile-safe layouts so status, ID, dates, names, and check-in times remain separated and readable.
- [x] Teacher My Classes actions are visually grouped into class tools and class status/removal, with touch-sized buttons and a single-column fallback on narrow phones.
- [x] Student quiz/exam continuation controls use larger mobile copy, code inputs, and buttons with safe-area and iOS input sizing.
- [x] Teacher Stream Topics panel now has stronger visual hierarchy, per-topic post counts, useful empty-state guidance, and responsive topic tiles.
- [x] Student locked quiz/exam continuation card spans the full mobile card width, with a clearer warning panel and larger code/continue controls.
- [x] Teacher Subjects now opens Add/Edit subject forms in the shared responsive modal pattern instead of expanding the page inline.
- [x] Teacher Class Reports use full-width iOS-safe attendance date filters; attendance records open in a scrollable modal scoped to the selected class.
- [x] Teacher My Classes cards provide a per-class subject details modal with section, room, status, join policy, class code, and direct classroom navigation.
- [x] Landing page header branding now uses the Quorvia app icon asset instead of a graduation cap glyph.
- [x] Teacher Class Reports print flow now includes attendance detail records from the per-class modal in Print / Save PDF output.
- [x] Teacher Class Reports now resolve each class’s subject name so attendance filters and detail modals identify the subject and class section together.
- [x] Teacher attendance and published-grade CSV exports now include a separate subject column for easier per-subject record sorting.
- [x] Teacher Class Reports attendance details modal now moves keyboard focus inside, traps Tab navigation, closes on Escape, restores focus on close, and announces the selected class and date/count summary (no SQL change).
- [x] Teacher Class Reports keeps missing pass/fail values distinct from failing results in the summary, result filter, table, and CSV; class averages use only available percentages (no SQL change).
- [x] Teacher Class Reports now show subject and class context in attendance and grade summaries and detail headings, helping distinguish similarly named classes (no SQL change).
- [x] Teacher question authoring now includes a collapsible, live student-view preview for question text, response type, answer choices, and points without exposing answer keys (no SQL change).
- [x] Teacher multiple-choice answer-key selection now labels each option with the actual choice text, reducing mistakes when assigning the correct answer (no SQL change).
- [x] Teacher assessment authoring rejects repeated choice labels case-insensitively and explains how to fix the ambiguous answer list (no SQL change).
- [x] Teacher quiz and exam scheduling constrains the close-time picker to the opening time and clears a now-invalid close time when the opening changes (no SQL change).
- [x] Teacher question preview now shows “Points not set” when the required points field is empty, rather than implying that one point will be saved (no SQL change).
- [x] The assessment-level student preview now uses checkbox markers for multiple-select items and radio markers for single-choice items (no SQL change).
- [x] Teacher and student quiz/exam search now includes the linked topic name alongside title, instructions, and activity type (no SQL change).
- [x] Quiz/exam search labels now explain that titles, instructions, and topics are searchable; the no-results state gives matching recovery guidance (no SQL change).
- [x] Teacher question bank empty search results now offer one-tap reset of both the text search and question-type filter (no SQL change).
- [x] Quiz/exam question picker now offers a one-tap search and type-filter reset when the selected filters hide all available questions (no SQL change).
- [x] Teachers can open Add question directly from the empty quiz/exam question picker; the assessment draft stays open underneath the question editor (no SQL change).
- [x] When question filters hide all available items in the quiz/exam picker, teachers can either clear filters or add a new question without leaving the draft (no SQL change).
- [x] Gradebook publish action stays disabled until at least one student has a calculated overall grade, with guidance explaining how to make grades ready (no SQL change).
- [x] Teacher gradebook weight setup now shows the live assignment/assessment total, validates both required values, and enables Save only when the weights equal 100% (no SQL change).
- [x] Student assessment question-jump buttons now move focus to the selected question as they scroll it into view, improving keyboard and screen-reader navigation (no SQL change).
- [x] Gradebook calculation guidance now explains that categories without graded items are excluded from the weighted total (no SQL change).
- [x] Grade publish confirmation now moves focus inside, traps keyboard navigation, closes on Escape, restores focus, and announces its summary to assistive technology (no SQL change).
- [x] Teacher question and assessment editor dialogs now trap keyboard focus, support Escape, restore focus on close, and preserve return focus when opening the question editor above an assessment draft (no SQL change).

- [x] Teacher question editor preserves separate multiple-choice and true/false answer selections while switching question types (no SQL change).
- [x] Student assessment answer-save warning clears after all pending answers successfully retry, so recovered connectivity is reflected accurately (no SQL change).
- [x] Teacher multiple-choice editing keeps the correct answer tied to the same choice when options are inserted or reordered (no SQL change).
- [x] Teacher multiple-select answer keys now stay attached to the same choice when choices are inserted or reordered, including repeated labels during editing (no SQL change).
- [x] Mobile quiz and exam cards use readable type sizes and 44px touch targets for answer choices, actions, and continuation-code controls (no SQL change).
- [x] Quiz and exam draft/publish actions now stay disabled until at least one question is selected, with the requirement shown at the question picker (matches the SQL draft rule).
- [x] Sending a missed-exam request now refreshes its status quietly, keeping the Take Exam page in place and preserving the success notice.
- [x] Take Exam serializes code redemption and missed-exam requests so concurrent actions cannot overwrite shared progress or feedback state.
- [x] Missed-exam cards show the class and section so students can distinguish assessments with similar titles.
- [x] Take Exam now fetches published exams and class labels concurrently to remove a sequential network round trip.
- [x] Multiple-choice answer preservation now uses occurrence-aware choice matching, including temporarily repeated labels during editing.
- [x] Take Exam identifies missed assessments by subject, class, and section when subject details are available.
- [x] Student Take Exam adds a filter for larger missed-exam lists, matching exam titles, subjects, classes, and sections.
- [x] Teacher missed-exam code display now tracks the 30-minute expiry and hides the copy action for expired codes.
- [x] Teacher one-time-code copying now confirms success and provides an iOS/mobile manual-copy fallback when clipboard permission is unavailable.
- [x] The Take Exam search remains visible while a filter is active, even if the number of missed exams drops below the display threshold.
- [x] Teacher assessment review uses more readable mobile roster/status text and 44px action targets for attempts and missed-exam approvals.
- [x] Take Exam skips the optional subject lookup when enrolled classes have no subject IDs, avoiding an empty-list query.
- [x] Class invitation codes are no longer selected directly from the shared classes table; teachers and Super Admins fetch only authorized codes through the role-scoped SQL step 91 RPC.
- [x] The read-only Supabase teacher-pilot preflight now verifies that class invitation codes cannot be selected directly and the authorized code RPC is callable only by authenticated users (through SQL step 91).
- [x] Added the step 91 invitation-code authorization check to the teacher pilot guide, including role and cross-teacher isolation checks.
- [x] Extended the read-only step 77 preflight to verify the step 91 class-code RPC includes owner-teacher scoping and the Super Admin branch, alongside its grants.
- [x] Student class-code joins now report invalid-code and rate-limit outcomes explicitly; SQL step 92 applies an account-scoped cooldown after repeated invalid guesses and keeps throttle state inaccessible to client roles.
- [x] Teacher quiz continuation-code rendering now uses the issued code string and safe copy helper; the production TypeScript/Vite build passes.
- [x] Split the deferred LiveKit UI and client packages into separate cacheable chunks; production build reduced the largest chunk from 751 KB to 621 KB, though Vite still reports the client chunk above 500 KB.
- [x] Quiz/exam-only responsive styles now load with the lazy Classwork or Take Exam route instead of the initial app shell, reducing the initial CSS from 476.77 KB to 462.95 KB (gzip 83.21 KB to 80.71 KB).
- [x] Assignment file-draft uploads are serialized per assignment; replacing a file preserves the prior uploaded file until the replacement saves, and failed uploads retain newer text/link edits.
- [x] Assignment response-draft status now distinguishes an active file upload from text/link autosaving.
- [x] Students can retry a failed assignment draft save directly, and the status text distinguishes an active file upload from autosaving.
- [x] Assignment refresh now preserves newer local drafts and drafts with an active/failed save, preventing a stale server response from replacing recently typed student work.
- [x] Repaired corrupted loading/retry/status text and modal close labels in the student/teacher assignment classwork UI.
- [x] Repaired corrupted loading, exam-code, missed-request, and class-detail labels in the student Take Exam flow.
- [x] Repaired corrupted loading, saving, code-verification, lockout, and modal close labels throughout teacher/student quiz and exam flows.
- [x] Quiz takers can retry failed automatic answer saves directly; offline feedback keeps pending answers visible and a retry action becomes available when online.
- [x] Teacher exam lock review now shows continuation-code expiry and exposes a replacement action after the 30-minute window.
- [x] Students can restart a failed exam monitoring connection in place while retaining the active attempt and answers.
- [x] Student classroom streams now explain when scheduled-post timing checks fail and continue retrying automatically; publish-time row security still prevents early post visibility.
- [x] Students can retry scheduled notification catch-up after applying a missing SQL step, without reloading the workspace.
- [x] Live-class raised-hand indicators now clear when a participant disconnects, avoiding stale names in the room interaction bar.
- [x] Calendar month changes clear the previous month's event markers while new schedule data loads, so stale deadlines cannot be mistaken for the selected month if a request fails.
