import { ArrowLeft, GraduationCap } from 'lucide-react'
import { Link } from 'react-router-dom'

type LegalKind = 'terms' | 'privacy'
type LegalSection = {
  heading: string
  paragraphs: string[]
  bullets?: string[]
  links?: { label: string; href: string }[]
}

const sections: Record<LegalKind, { title: string; intro: string; content: LegalSection[] }> = {
  terms: {
    title: 'Terms and Conditions',
    intro: 'These terms describe the rules for using Quorvia, a learning, assessment, and examination platform. By using Quorvia, you agree to these terms and to the applicable instructions from your teacher or school.',
    content: [
      { heading: '1. Who may use Quorvia', paragraphs: [
        'Quorvia provides separate workspaces for students, teachers, and the Quorvia Super Admin. Students use their own account to join teacher-managed classes. A parent or legal guardian should review these terms with a student who is not old enough to accept them independently.',
        'Teachers create and manage their own subjects, classes, classwork, attendance, and grades. The Super Admin manages teacher invitations and platform account access; teachers make classroom and academic decisions.'
      ] },
      { heading: '2. Your account and sign-in sessions', paragraphs: [
        'Use accurate account details, keep your password and one-time codes private, and tell your teacher or the Super Admin if you believe someone else has accessed your account. Do not share an account, impersonate another person, or submit work using another person’s account.',
        'Quorvia allows one active device session per account. Signing in on another device ends the earlier session. If you did not start the new sign-in, change your password and contact the Super Admin.',
        'Do not bypass access controls or attempt to view classes, records, or assessment materials your account is not authorized to access.'
      ] },
      { heading: '3. Acceptable use and assessment conduct', paragraphs: [
        'Use Quorvia for authorized learning and teaching. Do not use it to harass others, upload unlawful or harmful material, disrupt the service, probe or attack its systems, distribute malware, or interfere with another person’s learning.',
        'During quizzes and examinations, follow your teacher’s instructions and the applicable school rules. Do not try to obtain answer keys, manipulate scores, or submit work on another student’s behalf.',
        'Automated assessment focus signals can be inaccurate. They are review aids and are not, by themselves, a final finding of misconduct. Your teacher reviews the attempt and decides what action to take under school rules.'
      ] },
      { heading: '4. Class materials, messages, and submissions', paragraphs: [
        'You keep any rights you already have in content you create. You allow Quorvia and the service providers needed to operate it to store, display, and process content you submit or upload to provide learning, assessment, feedback, and recordkeeping features.',
        'Only upload content you are permitted to share. Teachers can access materials and student work for classes they manage. Other students may see content a teacher publishes to the class, including posts, comments, and shared materials. Avoid putting sensitive personal information in a class post or assignment unless it is required for the activity.'
      ] },
      { heading: '5. Monitored assessments', paragraphs: [
        'Some quizzes and exams request camera and microphone permission. If you start a monitored assessment and grant permission, the assigned teacher can view and hear the live session. Quorvia does not provide an in-app recording feature for this assessment feed. If required permission is unavailable, the monitored assessment may not start.',
        'Face and direction checks run in the student’s browser and may produce inaccurate flags. Leaving the assessment screen may cover the questions, continue the timer, and generate a focus warning. A website cannot reliably block operating-system screenshots or photographs taken with another device.'
      ] },
      { heading: '6. Live classes', paragraphs: [
        'A teacher may start a live class for students enrolled in that class. When you join and grant device permission, your camera and microphone may be shared with people in the room. Live class tools include chat, reactions, raised hands, and screen sharing. The teacher can end the room for everyone.',
        'Quorvia does not provide an in-app recording feature for live classes. The video service provider processes the live connection to deliver the call.'
      ] },
      { heading: '7. Class records and decisions', paragraphs: [
        'Teachers manage enrollment reviews, class posts, attendance, assignment feedback, grades, and review of assessment flags for their classes. Contact the teacher about a class record or academic decision. Contact the Super Admin about an account or access issue.'
      ] },
      { heading: '8. Account access, deletion, and suspension', paragraphs: [
        'You may request account deletion from the Profile section. Quorvia asks you to confirm the request with your password. Deletion may remove associated account files and linked records; some audit or system records may be retained where needed for security, legal, or operational reasons. The last active Super Admin account cannot be deleted until another active Super Admin exists.',
        'The Super Admin may suspend or remove account access for platform security or operational reasons, subject to applicable law and school policy.'
      ] },
      { heading: '9. Availability and limitations', paragraphs: [
        'Quorvia depends on internet access, supported browsers, and third-party services for hosting, sign-in, file storage, and live communications. Features may be delayed or unavailable during an outage, maintenance, or network restriction. Do not rely on Quorvia as the only copy of important work; follow your teacher’s submission instructions.',
        'To the extent permitted by applicable law, Quorvia is provided as an educational technology service without a promise that it will always be available, error-free, or suitable for every particular purpose. Nothing in these terms limits rights that cannot legally be limited.'
      ] },
      { heading: '10. Changes and contact', paragraphs: [
        'These terms may change as Quorvia’s features or requirements change. The current version will be published here. For questions about a class or student record, contact your teacher or school. For account access or platform questions, contact the Quorvia Super Admin through your school’s usual support channel.'
      ] },
      { heading: '11. Developer', paragraphs: [
        'Quorvia is developed by ArkByte Technologies. This identifies the software developer and does not change your school’s or teacher’s role in managing class activities and records.'
      ] },
    ],
  },
  privacy: {
    title: 'Data Privacy Policy',
    intro: 'This policy explains what information Quorvia handles, why it is used, who may access it, and how to raise a privacy question. Quorvia supports teacher-managed classes, coursework, assessments, attendance, grades, and live classroom features.',
    content: [
      { heading: '1. Who manages information', paragraphs: [
        'Your school and teachers determine how classroom activities and academic records are used in their classes. The Quorvia system administrator manages platform accounts and configuration. The roles and responsibilities of each party can depend on the school’s arrangement and applicable law. Ask your school who to contact about a particular record or purpose.'
      ] },
      { heading: '2. Information Quorvia handles', paragraphs: ['The information used depends on the features you and your class use. It may include:'], bullets: [
        'Account details: name, email address, Student ID, role, account status, and profile picture.',
        'Class activity: class membership and requests, posts, comments, shared materials, assignment instructions, submitted answers, and uploaded files.',
        'Assessment records: quiz and exam attempts, saved answers, scores, teacher feedback, publication status, and focus flags associated with an attempt.',
        'Attendance and academic records: attendance sessions, check-ins, timestamps, grade calculations, and grades a teacher publishes.',
        'Account and security records: active sign-in session, teacher invitations, access changes, and audit events about administrative actions.',
        'Technical information needed for sign-in, app operation, security, and troubleshooting.'
      ] },
      { heading: '3. How information is used', paragraphs: [
        'Quorvia uses information to create and secure accounts; connect students and teachers to classes; share class updates and materials; receive, review, and grade work; run assessments; record attendance; publish academic results; send class notifications; support teacher invitations; and investigate service or security problems.',
        'The current app does not use student information for targeted advertising and does not provide an in-app purchase or subscription payment flow.'
      ] },
      { heading: '4. Who can access information', paragraphs: [
        'Students can access their own profile and the learning records made available to them. A teacher can access records for classes they manage, including relevant student work, attendance, and assessment information. The Super Admin manages teacher invitations, account roles and access status, and audit activity; that role is not used to manage teachers’ academic setup.',
        'Service providers may process information as needed to deliver the application, authentication, database, file storage, email invitations, or live communication. The deployed project configuration determines the providers and processing locations.'
      ] },
      { heading: '5. Camera, microphone, and assessment checks', paragraphs: [
        'A monitored assessment requests camera and microphone permission when the student starts. If permission is granted, the assigned teacher can view and hear the live session. Quorvia does not provide an in-app recording feature for this feed. The assessment page also runs face-presence and approximate direction checks in the student’s browser. These are automated estimates and may be wrong; a teacher should review them in context before making a decision.',
        'The face-analysis code and model are downloaded from jsDelivr and Google-hosted model storage. The browser uses them to analyze camera frames locally; Quorvia does not send those frames to those model-download hosts. Separately, after permission is granted, the live camera and microphone stream is sent through LiveKit so the assigned teacher can view and hear the session.',
        'Temporary assessment signals are used to show warnings and status to the teacher. They are not a recording of the student. The camera and microphone are not sent to the teacher before the student starts the monitored assessment and grants browser permission.'
      ] },
      { heading: '6. Live class media', paragraphs: [
        'In a live class, camera, microphone, screen sharing, chat, reactions, and raised-hand activity are shared with participants in that room as the feature is used. The teacher starts and ends the class call. Quorvia does not provide an in-app recording feature for live classes. LiveKit processes the real-time connection to deliver the call.'
      ] },
      { heading: '7. Storage, retention, and deletion', paragraphs: [
        'Account, class, and academic records are kept while needed to provide the service and maintain the class history, security, and applicable operational or legal records. Quorvia does not publish one fixed retention period for every record; retention can depend on school requirements and project configuration.',
        'You can request account deletion from Profile, with password confirmation. The deletion process removes the account and associated uploaded files handled by the configured function. Some audit or system records may remain where needed for security, legal, or operational reasons. Contact your teacher or school about how deletion affects class records.'
      ] },
      { heading: '8. Security and account controls', paragraphs: [
        'Quorvia uses authenticated accounts, role-based access, database permissions, and restricted file access to help limit information to the appropriate users. One active device session is allowed per account; a new sign-in ends the previous session. No internet service can guarantee perfect security, so keep your password private and report suspected account access to the Super Admin promptly.'
      ] },
      { heading: '9. Children and school use', paragraphs: [
        'Quorvia may be used by students who are children. Schools should provide the notices and obtain any authorization or guardian involvement required for their use of the service. A student or guardian can ask the school or teacher about the purposes and handling of a student’s classroom records.'
      ] },
      { heading: '10. Browser storage and optional sign-in', paragraphs: [
        'The app and authentication provider use browser storage needed to keep users signed in and operate the service. Blocking this storage may prevent sign-in or other features from working. Google sign-in is available only if the project administrator enables and configures that provider. The current app does not include advertising cookies.'
      ] },
      { heading: '11. Your privacy rights and requests', paragraphs: [
        'Under the Philippine Data Privacy Act, data subjects have rights that can include being informed, access, correction, objection, erasure or blocking in applicable cases, and filing a complaint with the National Privacy Commission. These rights may be subject to conditions and exceptions under law.',
        'For a class record, start with your teacher or school. For an account or platform request, contact the Quorvia Super Admin through your school’s usual support channel. State the account email, what information or action you are asking about, and how you can be reached. Do not send your password or unnecessary sensitive documents. The school or administrator may need to verify your identity before acting.'
      ], links: [
        { label: 'Read Republic Act No. 10173 (Data Privacy Act) from the National Privacy Commission', href: 'https://privacy.gov.ph/DATA-PRIVACY-ACT/' },
        { label: 'Read the National Privacy Commission’s data subject rights guide', href: 'https://privacy.gov.ph/data-subject-rights/' },
      ] },
      { heading: '12. Service providers and processing locations', paragraphs: [
        'The current Quorvia architecture uses Supabase for authentication, database, and file storage; Vercel for web hosting; and LiveKit for real-time audio/video when live features are used. Google authentication may be used if enabled by the project administrator. The project owner selects available provider settings and regions. Ask the Super Admin for the deployment-specific configuration.'
      ] },
      { heading: '13. Policy updates and contact', paragraphs: [
        'This policy may change when Quorvia features, providers, or requirements change. Material updates will be published on this page and communicated through the school’s usual channels where appropriate. For privacy questions, contact your school or teacher about class records and the Quorvia Super Admin about account or platform information.'
      ] },
    ],
  },
}

function sectionId(heading: string) {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

export function LegalPage({ kind }: { kind: LegalKind }) {
  const page = sections[kind]
  return <main className="legal-page">
    <header className="legal-header"><Link to="/" className="legal-brand"><span><GraduationCap size={20} /></span><strong>quorvia</strong></Link><Link className="legal-back" to="/login"><ArrowLeft size={15} /> Back to sign in</Link></header>
    <article className="legal-document">
      <div className="eyebrow eyebrow-dark">QUORVIA · LEARNING PLATFORM</div>
      <h1>{page.title}</h1>
      <p className="legal-intro">{page.intro}</p>
      <p className="legal-updated">Last updated: December 11, 2026</p>
      <nav className="legal-toc" aria-label="On this page"><strong>On this page</strong><div>{page.content.map(section => <a key={section.heading} href={`#${sectionId(section.heading)}`}>{section.heading.replace(/^\d+\.\s*/, '')}</a>)}</div></nav>
      {page.content.map(section => <section id={sectionId(section.heading)} key={section.heading}>
        <h2>{section.heading}</h2>
        {section.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        {section.bullets && <ul>{section.bullets.map(item => <li key={item}>{item}</li>)}</ul>}
        {section.links && <ul className="legal-resource-links">{section.links.map(item => <li key={item.href}><a href={item.href} target="_blank" rel="noreferrer">{item.label}</a></li>)}</ul>}
      </section>)}
      <div className="legal-footer"><Link to={kind === 'terms' ? '/privacy' : '/terms'}>{kind === 'terms' ? 'Read the Data Privacy Policy' : 'Read the Terms and Conditions'} <ArrowLeft size={14} /></Link></div>
    </article>
  </main>
}
