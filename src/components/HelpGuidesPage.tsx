import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, ClipboardList, FileText, GraduationCap, KeyRound, ShieldCheck, Users, Video } from 'lucide-react'
import { NavLink } from 'react-router-dom'

type Role = 'super_admin' | 'teacher' | 'student'
type Guide = { icon: typeof BookOpen; title: string; summary: string; steps: string[]; link?: { label: string; to: string } }

const teacherGuides: Guide[] = [
  { icon: BookOpen, title: 'Set up your teaching space', summary: 'Create your subjects and classes, then share a class code with students.', steps: ['Add a subject from Subjects.', 'Create a class under that subject.', 'Copy the class code from the class page and share it with your students.'], link: { label: 'Open subjects', to: '/subjects' } },
  { icon: Users, title: 'Review student requests', summary: 'Students can request to join your class with its code.', steps: ['Open the class and select People.', 'Check the student name and Student ID.', 'Approve or decline the request. Students receive an in-app update.'], link: { label: 'View classes', to: '/classes' } },
  { icon: FileText, title: 'Share classwork', summary: 'Publish assignments and class materials for your students.', steps: ['Open Classwork in a class.', 'Create an assignment and set its opening time, due date, and submission type.', 'Publish now or save it as a private draft to finish later.'], link: { label: 'Open classes', to: '/classes' } },
  { icon: ClipboardList, title: 'Create quizzes and exams', summary: 'Build timed assessments and review student attempts.', steps: ['Add questions from the class question bank.', 'Set the opening window, time limit, and attempts.', 'Publish the assessment, grade written responses, then release answer review when ready.'], link: { label: 'Open classes', to: '/classes' } },
  { icon: Video, title: 'Host a live class', summary: 'Start a private video room for students enrolled in your class.', steps: ['Open the class Live Class tab and start the room.', 'Allow camera or microphone access if you want to use those devices; you can toggle them during the call.', 'Students receive an in-app alert and can join. Use chat, reactions, raised hands, or screen sharing, then end the call for everyone when finished.'], link: { label: 'Open classes', to: '/classes' } },
  { icon: KeyRound, title: 'Help students access an exam', summary: 'Review a locked attempt or a request for a missed exam.', steps: ['Open the class assessment review or missed-exam requests in Classwork.', 'Review the saved attempt and proctoring context, or read the student’s explanation before deciding.', 'Issue a one-use access code when appropriate. It expires after 30 minutes; share it privately with that student.'], link: { label: 'Open classes', to: '/classes' } },
  { icon: CheckCircle2, title: 'Take attendance and publish grades', summary: 'Attendance and grade publication stay under your control.', steps: ['Start an attendance session in the class Attendance tab; students can scan the QR code or enter the rotating code.', 'Review returned assignment and assessment results.', 'Open the class Grades tab and compute and publish grades whenever you decide the results are ready. Students see the published snapshot in Reports.'], link: { label: 'Open classes', to: '/classes' } },
]

const studentGuides: Guide[] = [
  { icon: KeyRound, title: 'Sign in or create your account', summary: 'Choose the sign-in option that matches your Quorvia account.', steps: ['If your account already exists and Google sign-in has been enabled for Quorvia, choose Continue with Google and use the Google email linked to your account.', 'If you are a new student, choose Create account and enter the Student ID and name shown on your school records.', 'If Google sign-in says the provider is not enabled, ask the Quorvia project owner to finish the Google provider setup in Supabase.'], link: { label: 'Open sign in', to: '/login' } },
  { icon: GraduationCap, title: 'Join a class', summary: 'Use the class code provided by your teacher.', steps: ['Create a student account using your Student ID and name.', 'Open My Classes and enter the class code.', 'If the class requires approval, wait for your teacher to review your request.'], link: { label: 'Open my classes', to: '/classes' } },
  { icon: FileText, title: 'Complete assignments', summary: 'Your teacher’s instructions, files, and due dates are in Classwork.', steps: ['Open the assignment and review its due date and submission requirements.', 'Your text, link, and file choices can be saved privately as a draft.', 'Submit before the deadline. After grading, open the returned result to see your score and feedback.'], link: { label: 'View upcoming work', to: '/calendar' } },
  { icon: ClipboardList, title: 'Take an assessment', summary: 'Quizzes and exams open during the time set by your teacher.', steps: ['Allow camera or microphone only when a monitored assessment asks for access.', 'Your answers save as you work. Check the saved status before submitting.', 'After your teacher releases answer review, you can see your results and any question explanations.'], link: { label: 'View upcoming work', to: '/calendar' } },
  { icon: Video, title: 'Join a live class', summary: 'Join the video room your teacher starts for your class.', steps: ['Open the live-class notification or the class Live Class tab.', 'Tap Join class. Allow camera or microphone access if you want to use those devices; you can toggle them during the call.', 'Use chat, reactions, raised hand, and screen sharing while connected. The call ends for everyone when your teacher ends it.'], link: { label: 'Open my classes', to: '/classes' } },
  { icon: KeyRound, title: 'Request access to a missed exam', summary: 'Ask your teacher to let you take an exam that closed while you were unable to attend.', steps: ['Open Take Exam from the navigation menu.', 'Choose the missed exam and briefly explain why you could not take it.', 'If your teacher approves, enter the one-use code they send you. Codes expire after 30 minutes. If an in-progress exam locks after proctoring flags, ask your teacher to review the attempt and issue a continuation code.'], link: { label: 'Open Take Exam', to: '/take-exam' } },
  { icon: CalendarDays, title: 'Check attendance and grades', summary: 'See your class attendance history and published academic results.', steps: ['Open the class Attendance tab to check in with your teacher QR code or rotating code and review attendance history.', 'Open Reports to see your published class grades.', 'Only grades your teacher has published appear in your records.'], link: { label: 'Open reports', to: '/reports' } },
]

const adminGuides: Guide[] = [
  { icon: Users, title: 'Invite teachers', summary: 'Teacher accounts are created by the Super Admin.', steps: ['Open User Accounts and choose Teacher invitations.', 'Send an invitation to the teacher’s email address.', 'The teacher follows the invitation link to set a password, then manages their own subjects and classes.'], link: { label: 'Manage accounts', to: '/admin/users' } },
  { icon: ShieldCheck, title: 'Review account activity', summary: 'Use the audit log for administrative actions.', steps: ['Open Audit log to review recorded account and access changes.', 'Use User Accounts to activate or deactivate accounts when needed.', 'Teachers manage their own classwork, attendance, and grades.'], link: { label: 'Open audit log', to: '/admin/audit' } },
]

export function HelpGuidesPage({ role }: { role: Role }) {
  const guides = role === 'teacher' ? teacherGuides : role === 'student' ? studentGuides : adminGuides
  const heading = role === 'teacher' ? 'Teaching with Quorvia' : role === 'student' ? 'Learning with Quorvia' : 'Managing Quorvia'
  const intro = role === 'teacher'
    ? 'A quick guide to setting up classes and guiding students through their work.'
    : role === 'student'
      ? 'Find your classes, complete work, and keep track of your learning.'
      : 'Manage teacher access and account activity for the platform.'

  return <main className="page-content help-guides-page">
    <header className="help-guides-hero"><span className="help-guides-icon"><BookOpen size={20} /></span><div><span className="section-kicker">HELP & GUIDES</span><h1>{heading}</h1><p>{intro}</p></div></header>
    <div className="help-guides-grid">{guides.map(guide => {
      const Icon = guide.icon
      return <article className="help-guide-card" key={guide.title}><div className="help-guide-heading"><span><Icon size={18} /></span><div><h2>{guide.title}</h2><p>{guide.summary}</p></div></div><ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>{guide.link && <NavLink to={guide.link.to}>{guide.link.label}<ArrowRight size={15} /></NavLink>}</article>
    })}</div>
    <aside className="help-guides-note"><ShieldCheck size={17} /><p>Keep your sign-in details private. If you cannot access a feature, ask your teacher or Super Admin to check your account access.</p></aside>
  </main>
}
