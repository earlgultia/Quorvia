# Quorvia

Quorvia is a responsive learning and assessment platform. This repository is being built in the phases described in the project brief.

## Phase 1 setup

### Requirements
- Node.js 20 or newer
- A Supabase project

### Database
1. In Supabase Dashboard, open **SQL Editor**.
2. Run the numbered scripts in [`supabase/README.md`](supabase/README.md), one at a time and in order.
3. Create an account in Quorvia. New accounts start as students.
4. If the account is a teacher or initial super admin, promote it using the trusted owner query documented in the Supabase setup guide.

### Web app
1. The local `.env` file is already configured for this Supabase project.
2. If you replace `.env`, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; a Supabase publishable key is supported.
3. Never put a service-role key in `.env` values prefixed with `VITE_` or any frontend code.
4. Install and start:

       npm install
       npm run dev

5. Open the local URL printed by Vite. Supabase Auth email confirmation settings determine whether signup signs in immediately or asks the user to confirm by email.

### Google sign-in
The login page supports Google OAuth for students who already have a Quorvia account. Configure it once in Supabase and Google Cloud:

1. In Supabase Dashboard, open **Authentication → Providers → Google** and enable Google.
2. In Google Cloud Console, create a Web OAuth client. Add the callback URL shown by Supabase (usually `https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI.
3. Paste the Google client ID and client secret into the Supabase Google provider settings and save.
4. In Supabase **Authentication → URL Configuration**, add the deployed Quorvia origin and `http://localhost:5173/` to the allowed redirect URLs.
5. Use **Continue with Google** on Quorvia’s login page. Sign in with a Google account already linked to a Quorvia student profile. An unrelated Google account is returned to login with guidance to create a student account or request a teacher invitation.

### Production hosting and page refreshes

Quorvia uses client-side routes such as `/login` and `/classes`. The included `vercel.json` and `public/_redirects` make Vercel and Netlify serve the app entry page for those routes, so opening a saved route or refreshing it does not return a host-level 404. When using another hosting provider, configure its SPA rewrite so unknown page paths serve `/index.html` while asset requests remain unchanged. Add the deployed `/reset-password` URL to Supabase Auth redirect settings as well.

## Current implementation

Quorvia includes Supabase Auth, student signup with school ID, Google sign-in for configured accounts, super-admin teacher invitations and account administration, and teacher-owned subjects and classes with Stream, Classwork, Attendance, Grades, and People views. Classwork supports private file uploads and shared links, teacher submission alerts, and monitored quizzes/exams. Features require their corresponding numbered SQL steps; see `supabase/README.md`. See [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) for scope and next steps.

## Current app scope

The app now includes student self-signup with Student ID, teacher invitations through a server function, audited role/account management, class Stream/Work/People tabs, and private class materials. Apply SQL steps 1–10 and deploy the invite function before using the complete flow.

For password recovery, add the app origin (for local development, `http://localhost:5173`) and the `/reset-password` redirect URL to Supabase Auth URL configuration. Add your deployed app URL before production use.

## Phase 2 work now available

The Super Admin workspace is limited to teacher invitations, account roles and access status, and the audit log. Each teacher manages their own subjects, classes, enrollment requests, classwork, attendance, and grades. School-wide academic years, semesters, and grading-period setup are not part of the active workflow.


## Admin invitations

The admin screen can invite teacher accounts with the `invite-user` Supabase Edge Function. Students create their own student account. Deploy it with the Supabase CLI from the project folder and configure its server-only values:

    supabase functions deploy invite-user
    supabase secrets set APP_ORIGIN=https://your-app-domain.example

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to the function runtime. Never add the service-role secret to `.env` or frontend code. For local development, set `APP_ORIGIN` to the local app origin used in the browser. Add the same redirect URL in Supabase Auth URL configuration so invite links return to the app.


# Teacher pilot

Use [TEACHER_PILOT_READINESS.md](./TEACHER_PILOT_READINESS.md) for the concrete preflight, test-account workflow, and web/mobile proctoring checks. It distinguishes locally build-verified work from Supabase and device checks that still need to happen in the pilot environment.

