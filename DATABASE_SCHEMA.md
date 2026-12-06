# Database schema — current foundation

All primary keys use PostgreSQL UUIDs. Authenticated access is controlled by row-level security and the numbered SQL scripts under `supabase/`.

| Table | Purpose | Access |
|---|---|---|
| `profiles` | App profile linked to `auth.users`, with role and basic user details. | Users read their own row; active admins can read all. Users can update only permitted profile columns. Roles and activation change through an audited admin function. |
| `academic_years` | School year range and current-year marker. | Signed-in users read; admins manage. |
| `semesters` | Date range within an academic year. | Signed-in users read; admins manage. Date trigger enforces the parent year boundary. |
| `grading_periods` | Ordered date range within a semester. | Signed-in users read; admins manage. Date trigger enforces the semester boundary. |
| `school_grading_policies` | School-wide passing percentage and policy update time. | Signed-in users read; active super admins update through a guarded function. |
| `school_grade_bands` | Configurable percentage thresholds, labels, and descriptions. | Signed-in users read; active super admins replace the scale through a guarded function. |
| `subjects` | School subject catalog. | Signed-in users read; admins manage. |
| `classes` | Teacher-owned class, academic links, enrollment code, active/archive state. | Admins and assigned teachers read/manage; enrolled students read active classes. A trigger checks that the selected semester belongs to the selected year. |
| `class_enrollments` | Student join requests and enrollment state. | Students read their rows; assigned teachers/admins review and manage. Joining uses a code RPC, avoiding public class lookup. |
| `audit_logs` | Administrative account, class, and enrollment changes. | Active admins read. Writes are performed by trusted database functions. |

## Roles and account setup

`public.app_role` is `super_admin`, `teacher`, or `student`. Signup creates a student profile. The first admin is promoted by the trusted project owner. Later role and active-status changes use `admin_set_profile_access`, which prevents self-demotion/deactivation and prevents removing the last active admin.

## Secure class functions

- `join_class_with_code(text)` verifies the caller is an active student and the class is active, then creates one pending or enrolled record based on class settings. Duplicate requests return the existing status.
- `regenerate_class_enrollment_code(uuid)` lets an assigned teacher or admin rotate the code.
- `admin_review_enrollment(uuid, boolean)` checks class authority, sets the review status with database time, and records an audit event.
- `set_class_active(uuid, boolean)` checks class authority and records archive/reopen changes.
- Step 6 removes direct student enrollment inserts so joins must use the checked function.

## Not yet implemented

Attendance, student gradebook and academic records, grade calculations beyond the configured school scale, proctoring, notifications, and broader audit coverage still need dedicated schema and RLS before those screens are built.

Step 6 adds the `audit_logs` table and guarded functions for account role/status changes, enrollment review, and class archive/reopen. It removes the direct student insert policy; student joins must use the validated step 5 RPC. Academic date triggers keep semester and grading-period ranges within their parents and require a class year to match its semester.

Step 7 adds `admin_update_class(...)` for audited class detail changes and teacher reassignment. Only an active super admin may call it, and the selected teacher must have an active teacher profile.

Step 15 adds a school-wide passing threshold and editable percentage-to-grade bands. Active super admins save the policy atomically through `save_school_grading_policy(...)`; each change is recorded in `audit_logs`.

The admin invitation UI calls `supabase/functions/invite-user`. Deploy the function and set `APP_ORIGIN` as described in `README.md`; Supabase supplies the service-role secret only inside the function runtime. The function verifies the caller token and active super-admin profile before sending student/teacher invites.

## Classroom stream schema

Step 8 adds `class_topics`, `class_posts`, and `post_comments`. RLS limits topic and post access to enrolled students, assigned teachers, and active admins. Only class teachers/admins manage topics and posts; class members can comment on published posts. A trigger prevents a post from linking a topic from another class. Post and comment rows are added to Supabase Realtime when its standard publication exists.

Step 8 also lets class participants resolve basic profile names for people in their shared classes. Other profiles remain hidden by RLS.


## Student identity

Step 9 adds `profiles.middle_name` and requires new self-registered student accounts to provide `student_number`, first name, and last name. Middle name is optional. The Auth trigger assigns the student role for public signups and the teacher role for trusted Auth invitations. Existing student rows without an ID receive a clearly marked `LEGACY-...` value so they can be replaced with the school ID from the super-admin user list. Student ID changes are normalized and audited.


Step 10 creates `class_materials`, a private `class-materials` Storage bucket, membership-based read rules, teacher/admin upload/delete rules, and `get_class_people(uuid)`. File paths begin with the class UUID so Storage RLS can enforce the class membership. The roster function returns only the teacher and students in a class that the caller is authorized to access.
