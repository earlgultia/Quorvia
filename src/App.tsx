import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardList, GraduationCap, LayoutDashboard, LogOut, Menu, Settings2, ShieldCheck, UserRound, Users, X } from 'lucide-react'
import { supabase, supabaseConfigured } from './lib/supabase'
import { AuthScreen } from './components/AuthScreen'
import { LandingPage } from './components/LandingPage'
import { ResetPasswordPage } from './components/ResetPasswordPage'
import { LegalPage } from './components/LegalPage'
import { AdministrationPage } from './components/AdministrationPage'
import { AdminSectionPage } from './components/AdminSectionPage'
import { AdminClassControls } from './components/AdminClassControls'
import { GradingPolicy } from './components/GradingPolicy'
import { AdminUsersHome, AdminUsersSection } from './components/AdminUsersPage'
import { ClassesPage } from './components/ClassesPage'
import { CalendarPage } from './components/CalendarPage'
import { AcademicRecordsPage } from './components/AcademicRecordsPage'
import { StudentUpcomingWork } from './components/StudentUpcomingWork'
import { StudentAcademicSnapshot } from './components/StudentAcademicSnapshot'
import { StudentAttendanceSnapshot } from './components/StudentAttendanceSnapshot'
import { AdminAuditPage } from './components/AdminAuditPage'
import { TeacherReportsPage } from './components/TeacherReportsPage'
import { TeacherDashboard } from './components/TeacherDashboard'
import { AdminReportsPage } from './components/AdminReportsPage'
import { ClassroomPage } from './components/ClassroomPage'
import { NotificationsMenu } from './components/NotificationsMenu'
import { shortIdToUuid } from './lib/qr'
import './styles.css'

type Profile = { id: string; role: 'super_admin' | 'teacher' | 'student'; first_name: string; middle_name: string | null; last_name: string; student_number: string | null; is_active: boolean }

function isStandaloneApp() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [sessionNotice, setSessionNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    let alive = true
    supabase.auth.getSession().then(({ data, error: authError }) => {
      if (!alive) return
      if (authError) setError(authError.message)
      setSession(data.session)
      setLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (alive) { setSession(nextSession); setError('') }
    })
    return () => { alive = false; listener.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    const userId = session?.user.id
    if (!supabase || !userId || !session?.access_token) { setProfile(null); setActiveSessionId(null); return }
    const client = supabase
    let alive = true
    setProfile(null)
    setActiveSessionId(null)
    const initializeAccount = async () => {
      const deviceLabel = /ipad|iphone|ipod/i.test(navigator.userAgent) ? 'iPhone or iPad'
        : /android/i.test(navigator.userAgent) ? 'Android device' : 'Web browser'
      const { data: claimedSession, error: claimError } = await client.rpc('claim_user_session', { target_device_label: deviceLabel })
      if (!alive) return
      if (claimError || !claimedSession) {
        const message = `Single-device login could not be secured. Apply Supabase SQL step 36 and sign in again.${claimError ? ` (${claimError.message})` : ''}`
        setSessionNotice(message)
        setError(message)
        navigate('/login', { replace: true })
        await client.auth.signOut({ scope: 'local' })
        return
      }
      setSessionNotice('')
      setActiveSessionId(String(claimedSession))
      const { data, error: profileError } = await client.from('profiles')
        .select('id,role,first_name,middle_name,last_name,student_number,is_active').eq('id', userId).single()
      if (!alive) return
      if (profileError) setError(profileError.message)
      else { setProfile(data as Profile); setError('') }
    }
    void initializeAccount()
    return () => { alive = false }
  }, [session?.user.id, session?.access_token, navigate])

  useEffect(() => {
    const userId = session?.user.id
    if (!supabase || !userId || !activeSessionId) return
    let alive = true
    let displaced = false
    const client = supabase
    const forceLocalLogout = async () => {
      if (!alive || displaced) return
      displaced = true
      setSessionNotice('This account signed in on another device, so this device was logged out.')
      await client.auth.signOut({ scope: 'local' })
      navigate('/login', { replace: true })
    }
    const channel = client.channel(`active-session:${userId}:${activeSessionId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'active_user_sessions', filter: `user_id=eq.${userId}` }, payload => {
        const nextSessionId = (payload.new as { session_id?: string }).session_id
        if (nextSessionId && nextSessionId !== activeSessionId) void forceLocalLogout()
      })
      .subscribe()
    const poll = window.setInterval(async () => {
      const { data: isCurrent, error: checkError } = await client.rpc('is_current_user_session')
      if (alive && !checkError && isCurrent === false) void forceLocalLogout()
    }, 5000)
    return () => {
      alive = false
      window.clearInterval(poll)
      void client.removeChannel(channel)
    }
  }, [activeSessionId, session?.user.id, navigate])

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const checkin = params.get('a')
    const classId = params.get('c')
    if (!checkin && !classId) return
    const [shortSessionId, code, extra] = (checkin ?? '').split('.')
    if (!classId || !shortSessionId || !code || extra || !/^\d{6}$/.test(code)) {
      setError('This attendance QR link is invalid or incomplete.')
      navigate('/', { replace: true })
      return
    }
    try {
      const sessionId = shortIdToUuid(shortSessionId)
      const targetClassId = shortIdToUuid(classId)
      if (!session) {
        if (location.pathname !== '/login') navigate(`/login${location.search}`, { replace: true })
        return
      }
      navigate(`/classes/${targetClassId}?attendance=${encodeURIComponent(`${sessionId}.${code}`)}`, { replace: true })
    } catch {
      setError('This attendance QR link is invalid or incomplete.')
      navigate('/', { replace: true })
    }
  }, [location.pathname, location.search, navigate, session])

  useEffect(() => {
    if (!logoutOpen) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setLogoutOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [logoutOpen])

  if (!supabaseConfigured) return <SetupScreen />
  if (loading) return <div className="screen-center"><div className="loading-mark" /><span>Connecting to Quorvia…</span></div>
  if (!session) return <Routes><Route path='/reset-password' element={<ResetPasswordPage hasSession={false} />} /><Route path='/terms' element={<LegalPage kind="terms" />} /><Route path='/privacy' element={<LegalPage kind="privacy" />} /><Route path='/' element={isStandaloneApp() ? <Navigate to='/login' replace /> : <LandingPage />} /><Route path='/login' element={<AuthScreen onError={setError} error={error} sessionNotice={sessionNotice} onClearSessionNotice={() => setSessionNotice('')} />} /><Route path='/signup' element={<AuthScreen initialMode="signup" onError={setError} error={error} sessionNotice={sessionNotice} onClearSessionNotice={() => setSessionNotice('')} />} /><Route path='*' element={<LandingPage />} /></Routes>
  if (!profile || profile.id !== session.user.id) return <div className="screen-center"><div className="loading-mark" /><span>{error || 'Preparing your account…'}</span><button className="text-button" onClick={() => supabase?.auth.signOut()}>Sign out</button></div>
  if (!profile.is_active) return <div className="screen-center"><div className="notice-card"><ShieldCheck size={28} /><h1>Account is inactive</h1><p>Please contact your school administrator for access.</p><button className="button button-secondary" onClick={() => supabase?.auth.signOut()}>Sign out</button></div></div>

  const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || session.user.email || 'Quorvia user'
  const roleLabel = profile.role.replace('_', ' ')
  const signOut = async () => {
    const { error: signOutError } = await supabase!.auth.signOut()
    if (signOutError) { setError(signOutError.message); setLogoutOpen(false); return }
    setLogoutOpen(false); navigate('/login', { replace: true })
  }
  return <div className="app-shell">
    {menuOpen && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
    <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-icon"><GraduationCap size={20} /></div><div><strong>quorvia</strong><span>LEARNING PLATFORM</span></div><button className="icon-button sidebar-close" onClick={() => setMenuOpen(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="side-nav">
        <NavLink to="/" end onClick={() => setMenuOpen(false)}><LayoutDashboard size={18} />Overview</NavLink>
        {profile.role === 'super_admin' ? <>
          <NavLink to="/admin/academic" onClick={() => setMenuOpen(false)}><CalendarDays size={18} />Academic setup</NavLink>
          <NavLink to="/admin/classes" onClick={() => setMenuOpen(false)}><BookOpen size={18} />Classes & enrollment</NavLink>
          <NavLink to="/admin/users" onClick={() => setMenuOpen(false)}><Users size={18} />User accounts</NavLink>
          <NavLink to="/admin/policy" onClick={() => setMenuOpen(false)}><ShieldCheck size={18} />School policy</NavLink>
          <NavLink to="/admin/reports" onClick={() => setMenuOpen(false)}><ChartNoAxesCombined size={18} />Reports</NavLink>
          <NavLink to="/admin/audit" onClick={() => setMenuOpen(false)}><ClipboardList size={18} />Audit log</NavLink>
        </> : <>
          <NavLink to="/classes" onClick={() => setMenuOpen(false)}><BookOpen size={18} />My classes</NavLink>
          <NavLink to="/calendar" onClick={() => setMenuOpen(false)}><CalendarDays size={18} />Calendar</NavLink>
          <NavLink to="/reports" onClick={() => setMenuOpen(false)}><ChartNoAxesCombined size={18} />Reports</NavLink>
        </>}
        <NavLink to="/profile" onClick={() => setMenuOpen(false)}><UserRound size={18} />Profile</NavLink>
        <NavLink to="/settings" onClick={() => setMenuOpen(false)}><Settings2 size={18} />Settings</NavLink>
      </nav>
      <div className="sidebar-bottom"><div className="sidebar-help"><div className="help-icon"><ShieldCheck size={18} /></div><strong>Your learning space</strong><p>Classes and records are protected by your account permissions.</p></div><div className="profile-mini"><div className="avatar">{name.slice(0, 1).toUpperCase()}</div><div className="profile-mini-copy"><strong>{name}</strong><span>{roleLabel}</span></div><button className="icon-button" onClick={() => setLogoutOpen(true)} aria-label="Sign out"><LogOut size={17} /></button></div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMenuOpen(true)}><Menu size={20} /></button><div className="breadcrumbs">Quorvia <span>/</span> <b>{profile.role === 'super_admin' ? 'Admin console' : 'Workspace'}</b></div><div className="topbar-right"><div className="today-chip"><span className="status-dot" />Connected</div><NotificationsMenu userId={profile.id} /><div className="avatar avatar-small">{name.slice(0, 1).toUpperCase()}</div></div></header>
      <Routes>
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/" element={<Dashboard profile={profile} name={name} email={session.user.email ?? ""} />} />
        <Route path="/classes" element={<ClassesPage profile={profile} />} />
        <Route path="/calendar" element={profile.role === 'super_admin' ? <Navigate to="/" replace /> : <CalendarPage userId={profile.id} role={profile.role} />} />
        <Route path="/reports" element={profile.role === 'student' ? <AcademicRecordsPage userId={profile.id} /> : profile.role === 'teacher' ? <TeacherReportsPage userId={profile.id} /> : <Navigate to="/" replace />} />
        <Route path="/classes/:classId" element={<ClassroomPage userId={profile.id} role={profile.role} />} />
        <Route path="/profile" element={<ProfilePage profile={profile} email={session.user.email ?? ''} />} />
        <Route path="/settings" element={<ResetPasswordPage hasSession />} />
        <Route path="/admin/academic" element={profile.role === 'super_admin' ? <AdminSectionPage title="Academic setup" description="Manage academic years, subjects, semesters, and grading periods."><AdministrationPage /></AdminSectionPage> : <Navigate to="/" replace />} />
        <Route path="/admin/classes" element={profile.role === 'super_admin' ? <AdminSectionPage title="Classes & enrollment" description="Create classes, assign teachers, manage enrollment, and review student join requests."><AdminClassControls /></AdminSectionPage> : <Navigate to="/" replace />} />
        <Route path="/admin/users" element={profile.role === 'super_admin' ? <AdminUsersHome /> : <Navigate to="/" replace />} />
        <Route path="/admin/users/:view" element={profile.role === 'super_admin' ? <AdminUsersSection currentUserId={profile.id} /> : <Navigate to="/" replace />} />
        <Route path="/admin/policy" element={profile.role === 'super_admin' ? <AdminSectionPage title="School grading policy" description="Set the school-wide passing threshold and grade bands used by class gradebooks."><GradingPolicy /></AdminSectionPage> : <Navigate to="/" replace />} />
        <Route path="/admin/reports" element={profile.role === 'super_admin' ? <AdminReportsPage /> : <Navigate to="/" replace />} />
        <Route path="/admin/audit" element={profile.role === 'super_admin' ? <AdminAuditPage /> : <Navigate to="/" replace />} />
        <Route path="/administration" element={profile.role === 'super_admin' ? <Navigate to="/admin/academic" replace /> : <Navigate to="/" replace />} />
        <Route path="/reset-password" element={<ResetPasswordPage hasSession />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </main>
    {logoutOpen && <div className="logout-scrim" onMouseDown={event => { if (event.target === event.currentTarget) setLogoutOpen(false) }}><section className="logout-dialog" role="alertdialog" aria-modal="true" aria-labelledby="logout-title" aria-describedby="logout-description"><div className="logout-dialog-icon"><LogOut size={22} /></div><h2 id="logout-title">Log out?</h2><p id="logout-description">Are you sure you want to logout?</p><div className="logout-dialog-actions"><button className="logout-cancel" onClick={() => setLogoutOpen(false)}>No, stay</button><button className="logout-confirm" onClick={() => void signOut()}>Yes, log out</button></div></section></div>}
  </div>
}

function SetupScreen() {
  return <div className="setup-page"><div className="setup-card"><div className="brand setup-brand"><div className="brand-icon"><GraduationCap size={20} /></div><div><strong>quorvia</strong><span>LEARNING PLATFORM</span></div></div><div className="setup-kicker">PHASE 1 · PROJECT CONNECTION</div><h1>Connect your Supabase project</h1><p>Quorvia is ready for your project credentials. Add the two browser-safe values below to a local <code>.env</code> file.</p><div className="env-block"><span>VITE_SUPABASE_URL=https://…</span><span>VITE_SUPABASE_ANON_KEY=…</span></div><ol><li>Check that <code>.env</code> contains the Supabase project URL and publishable key.</li><li>Run the numbered SQL files in <code>supabase/</code>.</li><li>Restart the development server.</li></ol><div className="setup-note"><ShieldCheck size={18} /><span>Use the anon/publishable key only. Never put a service-role key in frontend configuration.</span></div></div></div>
}

function ProfilePage({ profile, email }: { profile: Profile; email: string }) {
  const fullName = [profile.first_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ')
  const initials = [profile.first_name, profile.last_name].filter(Boolean).map(part => part[0]).join('').toUpperCase()
  return <div className="page-content"><div className="welcome-row"><div><div className="eyebrow eyebrow-dark">YOUR ACCOUNT</div><h1>Profile</h1><p>Your account details and role information.</p></div></div><section className="panel profile-page-card"><div className="profile-page-heading"><div className="profile-page-avatar">{initials || <UserRound size={26} />}</div><div><span className="section-kicker">QUORVIA ACCOUNT</span><h2>{fullName || 'Account profile'}</h2><span className="profile-role-badge">{profile.role.replace('_', ' ')}</span></div></div><div className="profile-page-details"><div><span>FIRST NAME</span><strong>{profile.first_name || '—'}</strong></div><div><span>MIDDLE NAME</span><strong>{profile.middle_name || 'Not provided'}</strong></div><div><span>LAST NAME</span><strong>{profile.last_name || '—'}</strong></div>{profile.role === 'student' && <div><span>STUDENT ID</span><strong>{profile.student_number || 'Not provided'}</strong></div>}<div><span>EMAIL</span><strong>{email || 'Not provided'}</strong></div><div><span>ACCOUNT STATUS</span><strong className="profile-active-status">Active</strong></div></div></section></div>
}

function Dashboard({ profile, name, email }: { profile: Profile; name: string; email: string }) {
  const [classCount, setClassCount] = useState<number | null>(null)
  const [loadError, setLoadError] = useState('')
  useEffect(() => {
    if (!supabase || profile.role !== 'student') return
    supabase.from('classes').select('id', { count: 'exact', head: true }).then(({ count, error }) => {
      if (error) setLoadError(error.message); else setClassCount(count ?? 0)
    })
  }, [profile.role])
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'
  if (profile.role === 'super_admin') return <AdminOverview name={name} email={email} greeting={greeting} />
  if (profile.role === 'teacher') return <TeacherDashboard userId={profile.id} name={name} />
  const isStudent = profile.role === 'student'
  return <div className="page-content">
    {isStudent ? <section className="student-welcome-hero"><div className="student-welcome-copy"><div className="student-hero-kicker"><span /> STUDENT DASHBOARD</div><h1>{greeting}, <strong>{name.split(' ')[0]}</strong></h1><p>Your learning space is ready. What would you like to work on today?</p><div className="student-hero-actions"><NavLink to="/classes" className="student-hero-button">View my classes <ArrowRight size={16} /></NavLink><span className="student-date-pill"><CalendarDays size={15} />{new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</span></div></div></section> : <div className="welcome-row"><div><div className="eyebrow eyebrow-dark">YOUR QUORVIA WORKSPACE</div><h1>{greeting}, {name.split(' ')[0]}<span className="wave">&#10033;</span></h1><p>Your academic space is ready. Here is a clear view of where things stand.</p></div><div className="date-card"><CalendarDays size={18} /><div><span>TODAY</span><b>{new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date())}</b></div></div></div>}
    <div className={isStudent ? 'stat-grid student-stat-grid' : 'stat-grid'}>
      <div className="stat-card"><div className="stat-top"><span>MY CLASSES</span><div className="stat-icon indigo"><BookOpen size={18} /></div></div><strong>{classCount === null ? '...' : classCount}</strong><p>{isStudent ? 'Classes you are enrolled in' : 'Classes in your workspace'}</p><NavLink to="/classes" className="card-link">View classes <ArrowRight size={15} /></NavLink></div>
      <div className="stat-card stat-card-soft"><div className="stat-top"><span>ACCOUNT TYPE</span><div className="stat-icon violet"><Users size={18} /></div></div><strong className="role-value">{profile.role.replace('_', ' ')}</strong><p>Access follows your assigned role</p><div className="card-foot-note"><ShieldCheck size={14} /> Role protected by database policy</div></div>
      {!isStudent && <div className="stat-card stat-card-dark"><div className="stat-top"><span>WORKSPACE STATUS</span><div className="stat-icon dark-icon"><Settings2 size={18} /></div></div><strong className="connected-value"><i /> Connected</strong><p>Secure link to your Supabase project</p><div className="card-foot-note">Your data is up to date</div></div>}
    </div>
    {loadError && <div className="inline-error" role="alert">Could not load class totals: {loadError}</div>}
    <div className={isStudent ? 'dashboard-lower student-dashboard-lower' : 'dashboard-lower'}>
      {isStudent ? <section className="student-next-panel"><div className="student-next-icon"><BookOpen size={20} /></div><div className="student-next-copy"><span className="section-kicker">MY LEARNING SPACE</span><h2>{classCount === 0 ? 'Join a class to get started' : 'Your classes, all in one place'}</h2><p>{classCount === null ? 'Loading your class information...' : classCount === 0 ? 'Use the class code from your teacher to join and see your coursework.' : `${classCount} ${classCount === 1 ? 'class' : 'classes'} available. Open your classes to view updates, assignments, and quizzes.`}</p></div><NavLink to="/classes" className="student-next-link">{classCount === 0 ? 'Join a class' : 'Open classes'} <ArrowRight size={16} /></NavLink></section> : <section className="panel next-panel"><div className="panel-heading"><div><span className="section-kicker">GETTING STARTED</span><h2>Your learning space</h2></div><span className="panel-mark"><GraduationCap size={19} /></span></div><p className="panel-description">Quorvia brings your classes and academic tools together. Your available classes will appear here as your workspace grows.</p><NavLink to="/classes" className="button button-secondary">Explore my classes <ArrowRight size={16} /></NavLink><div className="panel-decoration"><div /><div /><div /></div></section>}
      {!isStudent && <section className="panel checklist-panel"><div className="panel-heading"><div><span className="section-kicker">ACCOUNT</span><h2>Profile overview</h2></div><div className="profile-large">{name.slice(0, 1).toUpperCase()}</div></div><div className="profile-detail"><span>NAME</span><b>{name}</b></div><div className="profile-detail"><span>EMAIL</span><b>{email || 'No email available'}</b></div><div className="profile-detail"><span>ROLE</span><b className="role-pill">{profile.role.replace('_', ' ')}</b></div></section>}
    </div>
    {isStudent && <><StudentUpcomingWork userId={profile.id} /><StudentAttendanceSnapshot userId={profile.id} /><StudentAcademicSnapshot userId={profile.id} /></>}
  </div>
}

function AdminOverview({ name, email, greeting }: { name: string; email: string; greeting: string }) {
  const [stats, setStats] = useState({ teachers: 0, students: 0, classes: 0, pending: 0, years: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!supabase) return
    let active = true
    Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'teacher'),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
      supabase.from('classes').select('id', { count: 'exact', head: true }),
      supabase.from('class_enrollments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('academic_years').select('id', { count: 'exact', head: true }),
    ]).then(([teachers, students, classes, pending, years]) => {
      if (!active) return
      const failed = [teachers, students, classes, pending, years].find(result => result.error)
      if (failed?.error) setError(failed.error.message)
      else setStats({ teachers: teachers.count ?? 0, students: students.count ?? 0, classes: classes.count ?? 0, pending: pending.count ?? 0, years: years.count ?? 0 })
      setLoading(false)
    })
    return () => { active = false }
  }, [])
  const value = (count: number) => loading ? '…' : count
  return <div className="page-content admin-overview">
    <section className="admin-overview-hero"><div><div className="eyebrow">SUPER ADMIN WORKSPACE</div><h1>{greeting}, {name.split(' ')[0]}</h1><p>Manage school access, academic structure, classes, and grading policy from one place.</p><span className="admin-overview-email"><ShieldCheck size={14} /> Signed in as {email}</span></div><NavLink to="/admin/users" className="admin-primary-link"><Users size={16} /> Manage accounts <ArrowRight size={15} /></NavLink></section>
    {error && <div className="inline-error" role="alert">Could not load the admin overview: {error}</div>}
    <div className="admin-overview-stats"><article><span>TEACHERS</span><strong>{value(stats.teachers)}</strong><small>Staff accounts</small></article><article><span>STUDENTS</span><strong>{value(stats.students)}</strong><small>Student accounts</small></article><article><span>CLASSES</span><strong>{value(stats.classes)}</strong><small>Across the school</small></article><article className={stats.pending ? 'has-pending' : ''}><span>JOIN REQUESTS</span><strong>{value(stats.pending)}</strong><small>{stats.pending ? 'Need a review' : 'Nothing waiting'}</small></article></div>
    <div className="admin-overview-grid"><section className="admin-overview-section"><div className="section-kicker">ADMINISTRATION</div><h2>School controls</h2><p>Choose a task to open the relevant management tools.</p><div className="admin-quick-links"><NavLink to="/admin/academic"><CalendarDays size={19} /><span><strong>Academic setup</strong><small>{value(stats.years)} academic years · semesters and grading periods</small></span><ArrowRight size={16} /></NavLink><NavLink to="/admin/classes"><BookOpen size={19} /><span><strong>Classes & enrollment</strong><small>Edit classes, assign teachers, review student requests</small></span><ArrowRight size={16} /></NavLink><NavLink to="/admin/users"><Users size={19} /><span><strong>User accounts</strong><small>Invite teachers, review accounts, update access</small></span><ArrowRight size={16} /></NavLink><NavLink to="/admin/policy"><ShieldCheck size={19} /><span><strong>School grading policy</strong><small>Set passing percentage and grade bands</small></span><ArrowRight size={16} /></NavLink></div></section><section className="admin-overview-section admin-overview-note"><span className="admin-note-mark"><ShieldCheck size={20} /></span><div className="section-kicker">ACCOUNT</div><h2>{name}</h2><p>{email || 'Email unavailable'}</p><NavLink to="/profile">View profile <ArrowRight size={14} /></NavLink></section></div>
  </div>
}
