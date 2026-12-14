import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen, CalendarDays, Camera, ChartNoAxesCombined, CircleHelp, ClipboardCheck, ClipboardList, Eye, EyeOff, GraduationCap, KeyRound, LayoutDashboard, LogOut, Mail, Menu, RefreshCw, Settings2, ShieldAlert, ShieldCheck, Trash2, UserRound, Users, WifiOff, X } from 'lucide-react'
import { supabase, supabaseConfigured } from './lib/supabase'
import { NotificationsMenu } from './components/NotificationsMenu'
import { shortIdToUuid } from './lib/qr'
import './styles.css'
import './styles-exam.css'

const AuthScreen = lazy(() => import('./components/AuthScreen').then(module => ({ default: module.AuthScreen })))
const LandingPage = lazy(() => import('./components/LandingPage').then(module => ({ default: module.LandingPage })))
const ResetPasswordPage = lazy(() => import('./components/ResetPasswordPage').then(module => ({ default: module.ResetPasswordPage })))
const LegalPage = lazy(() => import('./components/LegalPage').then(module => ({ default: module.LegalPage })))
const AdminUsersHome = lazy(() => import('./components/AdminUsersPage').then(module => ({ default: module.AdminUsersHome })))
const AdminUsersSection = lazy(() => import('./components/AdminUsersPage').then(module => ({ default: module.AdminUsersSection })))
const ClassesPage = lazy(() => import('./components/ClassesPage').then(module => ({ default: module.ClassesPage })))
const CalendarPage = lazy(() => import('./components/CalendarPage').then(module => ({ default: module.CalendarPage })))
const AcademicRecordsPage = lazy(() => import('./components/AcademicRecordsPage').then(module => ({ default: module.AcademicRecordsPage })))
const StudentUpcomingWork = lazy(() => import('./components/StudentUpcomingWork').then(module => ({ default: module.StudentUpcomingWork })))
const StudentAcademicSnapshot = lazy(() => import('./components/StudentAcademicSnapshot').then(module => ({ default: module.StudentAcademicSnapshot })))
const StudentAttendanceSnapshot = lazy(() => import('./components/StudentAttendanceSnapshot').then(module => ({ default: module.StudentAttendanceSnapshot })))
const AdminAuditPage = lazy(() => import('./components/AdminAuditPage').then(module => ({ default: module.AdminAuditPage })))
const TeacherReportsPage = lazy(() => import('./components/TeacherReportsPage').then(module => ({ default: module.TeacherReportsPage })))
const TeacherDashboard = lazy(() => import('./components/TeacherDashboard').then(module => ({ default: module.TeacherDashboard })))
const TeacherSubjectsPage = lazy(() => import('./components/TeacherSubjectsPage').then(module => ({ default: module.TeacherSubjectsPage })))
const ClassroomPage = lazy(() => import('./components/ClassroomPage').then(module => ({ default: module.ClassroomPage })))
const HelpGuidesPage = lazy(() => import('./components/HelpGuidesPage').then(module => ({ default: module.HelpGuidesPage })))
const TakeExamPage = lazy(() => import('./components/TakeExamPage').then(module => ({ default: module.TakeExamPage })))

type Profile = { id: string; role: 'super_admin' | 'teacher' | 'student'; first_name: string; middle_name: string | null; last_name: string; student_number: string | null; is_active: boolean; avatar_url: string | null; avatar_updated_at: string | null }

function isStandaloneApp() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function withTimeout<T>(request: PromiseLike<T>, timeoutMs: number): Promise<T> {
  let timeoutId: number | undefined
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error('The account check is taking longer than expected. Check your connection and try again.')), timeoutMs)
  })
  return Promise.race([Promise.resolve(request), timeout]).finally(() => {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId)
  })
}

function preloadWorkspaceRoute(path: string, role: Profile['role']) {
  const preloads: Record<string, () => Promise<unknown>> = {
    '/': () => role === 'teacher'
      ? import('./components/TeacherDashboard')
      : role === 'student'
        ? Promise.all([
          import('./components/StudentUpcomingWork'),
          import('./components/StudentAttendanceSnapshot'),
          import('./components/StudentAcademicSnapshot'),
        ])
        : Promise.resolve(),
    '/classes': () => Promise.all([
      import('./components/ClassesPage'),
      import('./components/ClassroomPage'),
      import('./components/ClassworkPanel'),
      import('./components/AttendancePanel'),
      import('./components/GradebookPanel'),
      import('./components/PeoplePanel'),
    ]),
    '/calendar': () => import('./components/CalendarPage'),
    '/subjects': () => import('./components/TeacherSubjectsPage'),
    '/take-exam': () => import('./components/TakeExamPage'),
    '/admin/users': () => import('./components/AdminUsersPage'),
    '/admin/audit': () => import('./components/AdminAuditPage'),
    '/help': () => import('./components/HelpGuidesPage'),
    '/settings': () => import('./components/ResetPasswordPage'),
  }
  if (path === '/reports') {
    preloads[path] = role === 'teacher'
      ? () => import('./components/TeacherReportsPage')
      : () => import('./components/AcademicRecordsPage')
  }
  void preloads[path]?.().catch(() => undefined)
}

function preloadPrimaryRoutes(role: Profile['role']) {
  const paths = role === 'student'
    ? ['/', '/classes', '/calendar', '/reports', '/take-exam']
    : role === 'teacher'
      ? ['/', '/classes', '/calendar', '/reports', '/subjects']
      : ['/admin/users', '/admin/audit']
  paths.forEach(path => preloadWorkspaceRoute(path, role))
}

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileRetry, setProfileRetry] = useState(0)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [sessionNotice, setSessionNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)
  const [error, setError] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  const location = useLocation()

  useEffect(() => { navigateRef.current = navigate }, [navigate])

  useEffect(() => {
    const updateNetworkStatus = () => setIsOnline(navigator.onLine)
    window.addEventListener('online', updateNetworkStatus)
    window.addEventListener('offline', updateNetworkStatus)
    return () => {
      window.removeEventListener('online', updateNetworkStatus)
      window.removeEventListener('offline', updateNetworkStatus)
    }
  }, [])

  useEffect(() => {
    if (!profile) return
    let timer: number | undefined
    let idleId: number | undefined
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
      cancelIdleCallback?: (handle: number) => void
    }
    if (idleWindow.requestIdleCallback) idleId = idleWindow.requestIdleCallback(() => preloadPrimaryRoutes(profile.role), { timeout: 900 })
    else timer = window.setTimeout(() => preloadPrimaryRoutes(profile.role), 450)
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
      if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId)
    }
  }, [profile?.id, profile?.role])

  useEffect(() => {
    const client = supabase
    if (!client) { setLoading(false); return }
    let alive = true
    let authEventReceived = false
    void client.auth.getSession().then(({ data, error: authError }) => {
      if (!alive) return
      if (authEventReceived) return
      if (authError) setError(authError.message)
      setSession(data.session)
      setLoading(false)
    }).catch(failure => {
      if (!alive) return
      if (authEventReceived) return
      setSession(null)
      setError(failure instanceof Error ? failure.message : 'Could not restore your sign-in. Check your connection and try again.')
      setLoading(false)
    })
    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (alive) { authEventReceived = true; setSession(nextSession); setError(''); setLoading(false) }
    })
    return () => { alive = false; listener.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    const userId = session?.user.id
    if (!supabase || !userId) { setProfile(null); setActiveSessionId(null); return }
    const client = supabase
    let alive = true
    setProfile(null)
    setActiveSessionId(null)
    const initializeAccount = async () => {
      try {
        const authProviders = session?.user.app_metadata.providers
        const signedInWithGoogle = session?.user.app_metadata.provider === 'google'
          || (Array.isArray(authProviders) && authProviders.includes('google'))
        const rejectUnregisteredGoogle = async () => {
          const message = 'This Google account is not registered with Quorvia. Choose the Google account linked to your student profile, create a student account first, or ask your Super Admin for a teacher invitation.'
          setSessionNotice(message)
          setError(message)
          navigateRef.current('/login', { replace: true })
          await client.auth.signOut({ scope: 'local' })
        }
        const deviceLabel = /ipad|iphone|ipod/i.test(navigator.userAgent) ? 'iPhone or iPad'
          : /android/i.test(navigator.userAgent) ? 'Android device' : 'Web browser'
        // Keep session registration parallel with the secure profile RPC so
        // recovery does not add a round trip to healthy logins.
        const initialClaimRequest = client.rpc('claim_user_session', { target_device_label: deviceLabel })
        // A profile error can return before this parallel request is awaited.
        // Attach a rejection handler now so that path cannot leak an unhandled rejection.
        void Promise.resolve(initialClaimRequest).catch(() => undefined)
        const { data: profileResult, error: profileError } = await withTimeout(client.rpc('load_own_login_profile'), 15_000)
        if (!alive) return
        if (profileError || !profileResult || typeof profileResult !== 'object' || Array.isArray(profileResult)) {
          if (signedInWithGoogle && (profileError?.code === '23514' || profileError?.code === 'P0002')) {
            await rejectUnregisteredGoogle()
            return
          }
          const missingRpc = profileError?.code === 'PGRST202' || profileError?.code === '42883'
          setError(missingRpc
            ? 'Login recovery is not installed in Supabase yet. Run the latest SQL step 81, then try again.'
            : profileError?.message ?? 'Your account profile could not be loaded. Reload the page to retry.')
          return
        }
        const candidateProfile = profileResult as Partial<Profile>
        if (candidateProfile.id !== userId
          || !['super_admin', 'teacher', 'student'].includes(candidateProfile.role ?? '')
          || typeof candidateProfile.is_active !== 'boolean') {
          setError('Supabase returned incomplete account details. Select Try again; if this continues, verify SQL step 81 and your profile record.')
          return
        }
        const hasRegisteredName = Boolean(candidateProfile.first_name?.trim() && candidateProfile.last_name?.trim())
        const hasRegisteredStudentId = candidateProfile.role !== 'student' || Boolean(candidateProfile.student_number?.trim())
        if (signedInWithGoogle && (!hasRegisteredName || !hasRegisteredStudentId)) {
          await rejectUnregisteredGoogle()
          return
        }
        const profileData = {
          ...candidateProfile,
          avatar_url: candidateProfile.avatar_url ?? null,
          avatar_updated_at: candidateProfile.avatar_updated_at ?? null,
          middle_name: candidateProfile.middle_name ?? null,
        } as Profile
        // Start loading the first protected page while the single-device claim
        // completes. The account stays gated until that security check succeeds.
        preloadWorkspaceRoute('/', profileData.role)
        let claimResult: Awaited<typeof initialClaimRequest>
        try {
          claimResult = await withTimeout(initialClaimRequest, 15_000)
        } catch (cause) {
          if (!alive) return
          const detail = cause instanceof Error ? cause.message : 'The active-device check did not finish.'
          const message = `Single-device login could not be secured. Check your connection and sign in again. ${detail}`
          setSessionNotice(message)
          setError(message)
          navigateRef.current('/login', { replace: true })
          await client.auth.signOut({ scope: 'local' })
          return
        }
        // The first claim can race a profile repair for an older account.
        if (claimResult.error) {
          try {
            claimResult = await withTimeout(client.rpc('claim_user_session', { target_device_label: deviceLabel }), 15_000)
          } catch (cause) {
            if (!alive) return
            const detail = cause instanceof Error ? cause.message : 'The active-device check did not finish.'
            const message = `Single-device login could not be secured. Apply Supabase SQL step 36, check your connection, and sign in again. ${detail}`
            setSessionNotice(message)
            setError(message)
            navigateRef.current('/login', { replace: true })
            await client.auth.signOut({ scope: 'local' })
            return
          }
        }
        const { data: claimedSession, error: claimError } = claimResult
        if (!alive) return
        if (claimError || !claimedSession) {
          const message = `Single-device login could not be secured. Apply Supabase SQL step 36 and sign in again.${claimError ? ` (${claimError.message})` : ''}`
          setSessionNotice(message)
          setError(message)
          navigateRef.current('/login', { replace: true })
          await client.auth.signOut({ scope: 'local' })
          return
        }
        setSessionNotice('')
        setActiveSessionId(String(claimedSession))
        setProfile(profileData)
        setError('')
      } catch (cause) {
        if (!alive) return
        setError(cause instanceof Error ? cause.message : 'Your account could not be prepared. Check your connection and try again.')
      }
    }
    void initializeAccount()
    return () => { alive = false }
  }, [session?.user.id, profileRetry])

  useEffect(() => {
    const userId = session?.user.id
    if (!supabase || !userId || !activeSessionId) return
    let alive = true
    let displaced = false
    let fallbackPoll: number | undefined
    const client = supabase
    const forceLocalLogout = async () => {
      if (!alive || displaced) return
      displaced = true
      ;(window as Window & { __quorviaSigningOut?: boolean }).__quorviaSigningOut = true
      setSessionNotice('This account signed in on another device, so this device was logged out.')
      try {
        await client.auth.signOut({ scope: 'local' })
      } catch {
        // Always leave the protected workspace if clearing local auth rejects.
      } finally {
        navigate('/login', { replace: true })
        ;(window as Window & { __quorviaSigningOut?: boolean }).__quorviaSigningOut = false
      }
    }
    const checkCurrentSession = async () => {
      if (!alive || displaced || document.visibilityState !== 'visible') return
      try {
        const { data: isCurrent, error: checkError } = await client.rpc('is_current_user_session')
        if (alive && !checkError && isCurrent === false) void forceLocalLogout()
      } catch {
        // A transient network failure must not be treated as a displaced session;
        // the next interval, focus event, or Realtime update will check again.
      }
    }
    const startFallbackPolling = () => {
      if (fallbackPoll !== undefined) return
      fallbackPoll = window.setInterval(() => { void checkCurrentSession() }, 10_000)
    }
    const refreshOnReturn = () => { if (document.visibilityState === 'visible') void checkCurrentSession() }
    window.addEventListener('pageshow', refreshOnReturn)
    document.addEventListener('visibilitychange', refreshOnReturn)
    // The RPC is a fallback for browsers that cannot keep the Realtime channel connected.
    startFallbackPolling()
    const channel = client.channel(`active-session:${userId}:${activeSessionId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'active_user_sessions', filter: `user_id=eq.${userId}` }, payload => {
        const nextSessionId = (payload.new as { session_id?: string }).session_id
        if (nextSessionId && nextSessionId !== activeSessionId) void forceLocalLogout()
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          window.clearInterval(fallbackPoll)
          fallbackPoll = undefined
          // Catch a replacement that happened before this channel became ready.
          void checkCurrentSession()
        } else startFallbackPolling()
      })
    return () => {
      alive = false
      window.clearInterval(fallbackPoll)
      window.removeEventListener('pageshow', refreshOnReturn)
      document.removeEventListener('visibilitychange', refreshOnReturn)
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

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!menuOpen) return
    const mobileViewport = window.matchMedia('(max-width: 760px)').matches
    const previousBodyOverflow = document.body.style.overflow
    const menuToggle = document.querySelector<HTMLButtonElement>('.mobile-menu')
    const sidebar = document.getElementById('workspace-navigation')
    let focusFrame = 0
    if (mobileViewport) {
      document.body.style.overflow = 'hidden'
      focusFrame = window.requestAnimationFrame(() => sidebar?.querySelector<HTMLButtonElement>('.sidebar-close')?.focus())
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuToggle?.focus()
        return
      }
      if (!mobileViewport || event.key !== 'Tab' || !sidebar) return
      const focusable = Array.from(sidebar.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),[tabindex]:not([tabindex="-1"])'))
        .filter(element => element.getClientRects().length > 0)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !sidebar.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !sidebar.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('keydown', closeOnEscape)
      window.cancelAnimationFrame(focusFrame)
      if (mobileViewport) {
        document.body.style.overflow = previousBodyOverflow
        menuToggle?.focus()
      }
    }
  }, [menuOpen])

  if (!supabaseConfigured) return <SetupScreen />
  if (loading) return <div className="screen-center"><div className="loading-mark" /><span>Connecting to Quorvia…</span></div>
  if (!session && (window as Window & { __quorviaSigningOut?: boolean }).__quorviaSigningOut) return <div className="screen-center" role="status"><div className="loading-mark" /><span>Signing out…</span></div>
  if (!session) return <Suspense fallback={<div className="screen-center"><div className="loading-mark" /><span>Loading Quorvia…</span></div>}><Routes><Route path='/reset-password' element={<ResetPasswordPage hasSession={false} />} /><Route path='/terms' element={<LegalPage kind="terms" />} /><Route path='/privacy' element={<LegalPage kind="privacy" />} /><Route path='/' element={isStandaloneApp() ? <Navigate to={`/login${location.search}`} replace /> : <LandingPage />} /><Route path='/login' element={<AuthScreen onError={setError} error={error} sessionNotice={sessionNotice} onClearSessionNotice={() => setSessionNotice('')} />} /><Route path='/signup' element={<AuthScreen initialMode="signup" onError={setError} error={error} sessionNotice={sessionNotice} onClearSessionNotice={() => setSessionNotice('')} />} /><Route path='*' element={<LandingPage />} /></Routes></Suspense>
  if (!profile || profile.id !== session.user.id) return <div className="screen-center"><div className="loading-mark" /><span>{error || 'Preparing your account…'}</span>{error && <button className="text-button" onClick={() => { setError(''); setProfileRetry(value => value + 1) }}>Try again</button>}<button className="text-button" onClick={() => supabase?.auth.signOut()}>Sign out</button></div>
  if (!profile.is_active) return <div className="screen-center"><div className="notice-card"><ShieldCheck size={28} /><h1>Account is inactive</h1><p>Please contact the Quorvia Super Admin for access.</p><button className="button button-secondary" onClick={() => supabase?.auth.signOut()}>Sign out</button></div></div>

  const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || session.user.email || 'Quorvia user'
  const authProviders = session.user.app_metadata.providers
  const hasPasswordAuth = !Array.isArray(authProviders) || authProviders.includes('email')
  const adminUserView = location.pathname.split('/').filter(Boolean)[2]
  const currentPageLabel = location.pathname === '/' ? 'Overview'
    : location.pathname.startsWith('/classes/') ? 'Classroom'
      : location.pathname === '/classes' ? 'My classes'
        : location.pathname === '/subjects' ? 'Subjects'
          : location.pathname === '/take-exam' ? 'Take Exam'
            : location.pathname === '/calendar' ? 'Calendar'
              : location.pathname === '/reports' ? (profile.role === 'student' ? 'Academic records' : 'Class reports')
                : location.pathname === '/profile' ? 'Profile'
                  : location.pathname === '/settings' ? 'Settings'
                    : location.pathname === '/help' ? 'Help & guides'
                      : location.pathname === '/admin/audit' ? 'Audit log'
                        : location.pathname.startsWith('/admin/users') ? (!adminUserView ? 'User accounts' : adminUserView.replaceAll('-', ' '))
                          : 'Workspace'
  const loginQuery = new URLSearchParams(location.search)
  const attendancePayload = loginQuery.get('a')
  const attendanceClass = loginQuery.get('c')
  let postLoginDestination = '/'
  if (location.pathname === '/login' && attendancePayload && attendanceClass) {
    try { postLoginDestination = `/classes/${shortIdToUuid(attendanceClass)}?attendance=${encodeURIComponent(attendancePayload)}` }
    catch { postLoginDestination = '/' }
  }
  const signOut = async () => {
    // Close the call and its media/WebSocket state in a fresh app lifecycle.
    // A full route transition avoids the blank screen that can occur when
    // LiveKit teardown and React's signed-out route render race on mobile.
    const appWindow = window as Window & { __quorviaSigningOut?: boolean }
    appWindow.__quorviaSigningOut = true
    try {
      const { error: signOutError } = await supabase!.auth.signOut({ scope: 'local' })
      if (signOutError) {
        appWindow.__quorviaSigningOut = false
        setError(signOutError.message)
        setLogoutOpen(false)
        return
      }
      window.location.replace('/login')
    } catch (signOutFailure) {
      appWindow.__quorviaSigningOut = false
      setError(signOutFailure instanceof Error ? signOutFailure.message : 'Sign out failed. Please try again.')
      setLogoutOpen(false)
    }
  }
  return <div className="app-shell">
    <a className="skip-to-content" href="#workspace-main">Skip to main content</a>
    {menuOpen && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
    <aside id="workspace-navigation" className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-icon"><img src="/icon.svg" alt="" /></div><div><strong>quorvia</strong><span>LEARNING PLATFORM</span></div><button className="icon-button sidebar-close" onClick={() => setMenuOpen(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        <NavLink to="/" end onPointerEnter={() => preloadWorkspaceRoute('/', profile.role)} onPointerDown={() => preloadWorkspaceRoute('/', profile.role)} onFocus={() => preloadWorkspaceRoute('/', profile.role)} onClick={() => setMenuOpen(false)}><LayoutDashboard size={18} />Overview</NavLink>
        {profile.role === 'super_admin' ? <>
          <NavLink to="/admin/users" onPointerEnter={() => preloadWorkspaceRoute('/admin/users', profile.role)} onPointerDown={() => preloadWorkspaceRoute('/admin/users', profile.role)} onFocus={() => preloadWorkspaceRoute('/admin/users', profile.role)} onClick={() => setMenuOpen(false)}><Users size={18} />User accounts</NavLink>
          <NavLink to="/admin/audit" onPointerEnter={() => preloadWorkspaceRoute('/admin/audit', profile.role)} onPointerDown={() => preloadWorkspaceRoute('/admin/audit', profile.role)} onFocus={() => preloadWorkspaceRoute('/admin/audit', profile.role)} onClick={() => setMenuOpen(false)}><ClipboardList size={18} />Audit log</NavLink>
        </> : <>
          {profile.role === 'teacher' && <NavLink to="/subjects" onPointerEnter={() => preloadWorkspaceRoute('/subjects', profile.role)} onPointerDown={() => preloadWorkspaceRoute('/subjects', profile.role)} onFocus={() => preloadWorkspaceRoute('/subjects', profile.role)} onClick={() => setMenuOpen(false)}><BookOpen size={18} />Subjects</NavLink>}
          <NavLink to="/classes" onPointerEnter={() => preloadWorkspaceRoute('/classes', profile.role)} onPointerDown={() => preloadWorkspaceRoute('/classes', profile.role)} onFocus={() => preloadWorkspaceRoute('/classes', profile.role)} onClick={() => setMenuOpen(false)}><BookOpen size={18} />My classes</NavLink>
          {profile.role === 'student' && <NavLink to="/take-exam" onPointerEnter={() => preloadWorkspaceRoute('/take-exam', profile.role)} onPointerDown={() => preloadWorkspaceRoute('/take-exam', profile.role)} onFocus={() => preloadWorkspaceRoute('/take-exam', profile.role)} onClick={() => setMenuOpen(false)}><ClipboardCheck size={18} />Take Exam</NavLink>}
          <NavLink to="/calendar" onPointerEnter={() => preloadWorkspaceRoute('/calendar', profile.role)} onPointerDown={() => preloadWorkspaceRoute('/calendar', profile.role)} onFocus={() => preloadWorkspaceRoute('/calendar', profile.role)} onClick={() => setMenuOpen(false)}><CalendarDays size={18} />Calendar</NavLink>
          <NavLink to="/reports" onPointerEnter={() => preloadWorkspaceRoute('/reports', profile.role)} onPointerDown={() => preloadWorkspaceRoute('/reports', profile.role)} onFocus={() => preloadWorkspaceRoute('/reports', profile.role)} onClick={() => setMenuOpen(false)}><ChartNoAxesCombined size={18} />Reports</NavLink>
        </>}
      </nav>
    </aside>
    <main className="main-area" id="workspace-main" tabIndex={-1}>
      <header className="topbar"><button className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-navigation" onClick={() => setMenuOpen(true)}><Menu size={20} /></button><div className="breadcrumbs"><Link to="/">Quorvia</Link><span>/</span><b>{currentPageLabel}</b></div><div className="topbar-right"><div className="today-chip" role="status" aria-live="polite" aria-label={isOnline ? 'Device is online' : 'Device is offline'}><span className={`status-dot ${isOnline ? '' : 'status-dot-offline'}`} />{isOnline ? 'Online' : 'Offline'}</div><NotificationsMenu userId={profile.id} role={profile.role} /><ProfileMenu profile={profile} name={name} email={session.user.email ?? ''} onSignOut={() => setLogoutOpen(true)} /></div></header>
      {!isOnline && <div className="network-offline-banner" role="status"><WifiOff size={16} /><span><strong>You’re offline.</strong> Reconnect before submitting work or starting a live class.</span></div>}
      <Suspense fallback={<div className="route-loading-state" role="status" aria-live="polite"><div className="loading-mark" /><span>Opening page…</span></div>}><Routes>
        <Route path="/login" element={<Navigate to={postLoginDestination} replace />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/help" element={<HelpGuidesPage role={profile.role} />} />
        <Route path="/" element={<Dashboard profile={profile} name={name} email={session.user.email ?? ""} />} />
        <Route path="/classes" element={profile.role === 'super_admin' ? <Navigate to="/admin/users" replace /> : <ClassesPage profile={profile} />} />
        <Route path="/take-exam" element={profile.role === 'student' ? <TakeExamPage userId={profile.id} /> : <Navigate to="/" replace />} />
        <Route path="/subjects" element={profile.role === 'teacher' ? <TeacherSubjectsPage userId={profile.id} /> : <Navigate to="/" replace />} />
        <Route path="/calendar" element={profile.role === 'super_admin' ? <Navigate to="/" replace /> : <CalendarPage userId={profile.id} role={profile.role} />} />
        <Route path="/reports" element={profile.role === 'student' ? <AcademicRecordsPage userId={profile.id} /> : profile.role === 'teacher' ? <TeacherReportsPage userId={profile.id} /> : <Navigate to="/" replace />} />
        <Route path="/classes/:classId" element={profile.role === 'super_admin' ? <Navigate to="/admin/users" replace /> : <ClassroomPage userId={profile.id} role={profile.role} />} />
        <Route path="/profile" element={<ProfilePage profile={profile} email={session.user.email ?? ''} hasPasswordAuth={hasPasswordAuth} onProfileUpdated={setProfile} />} />
        <Route path="/settings" element={<ResetPasswordPage hasSession />} />
        <Route path="/admin/users" element={profile.role === 'super_admin' ? <AdminUsersHome /> : <Navigate to="/" replace />} />
        <Route path="/admin/users/:view" element={profile.role === 'super_admin' ? <AdminUsersSection currentUserId={profile.id} /> : <Navigate to="/" replace />} />
        <Route path="/admin/audit" element={profile.role === 'super_admin' ? <AdminAuditPage /> : <Navigate to="/" replace />} />
        <Route path="/administration" element={profile.role === 'super_admin' ? <Navigate to="/admin/users" replace /> : <Navigate to="/" replace />} />
        <Route path="/admin/academic" element={<Navigate to="/admin/users" replace />} />
        <Route path="/admin/classes" element={<Navigate to="/admin/users" replace />} />
        <Route path="/admin/policy" element={<Navigate to="/admin/users" replace />} />
        <Route path="/admin/reports" element={<Navigate to="/admin/users" replace />} />
        <Route path="/reset-password" element={<ResetPasswordPage hasSession />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes></Suspense>
    </main>
    {logoutOpen && <div className="logout-scrim" onMouseDown={event => { if (event.target === event.currentTarget) setLogoutOpen(false) }}><section className="logout-dialog" role="alertdialog" aria-modal="true" aria-labelledby="logout-title" aria-describedby="logout-description"><div className="logout-dialog-icon"><LogOut size={22} /></div><h2 id="logout-title">Log out?</h2><p id="logout-description">Are you sure you want to logout?</p><div className="logout-dialog-actions"><button className="logout-cancel" onClick={() => setLogoutOpen(false)}>No, stay</button><button className="logout-confirm" onClick={() => void signOut()}>Yes, log out</button></div></section></div>}
  </div>
}

function SetupScreen() {
  return <div className="setup-page"><div className="setup-card"><div className="brand setup-brand"><div className="brand-icon"><GraduationCap size={20} /></div><div><strong>quorvia</strong><span>LEARNING PLATFORM</span></div></div><div className="setup-kicker">PHASE 1 · PROJECT CONNECTION</div><h1>Connect your Supabase project</h1><p>Quorvia is ready for your project credentials. Add the two browser-safe values below to a local <code>.env</code> file.</p><div className="env-block"><span>VITE_SUPABASE_URL=https://…</span><span>VITE_SUPABASE_ANON_KEY=…</span></div><ol><li>Check that <code>.env</code> contains the Supabase project URL and publishable key.</li><li>Run the numbered SQL files in <code>supabase/</code>.</li><li>Restart the development server.</li></ol><div className="setup-note"><ShieldCheck size={18} /><span>Use the anon/publishable key only. Never put a service-role key in frontend configuration.</span></div></div></div>
}

const avatarUrlCache = new Map<string, { url: string | null; expiresAt: number }>()
const avatarUrlRequests = new Map<string, Promise<string | null>>()

function resolveAvatarUrl(avatar: string): Promise<string | null> {
  if (/^https?:\/\//i.test(avatar)) return Promise.resolve(avatar)
  const cached = avatarUrlCache.get(avatar)
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.url)
  const pending = avatarUrlRequests.get(avatar)
  if (pending) return pending
  const [path, cacheKey] = avatar.split('?')
  if (!supabase) return Promise.resolve(null)
  const request = supabase.storage.from('profile-avatars').createSignedUrl(path, 60 * 60 * 24)
    .then(({ data, error }) => {
      const url = error || !data ? null : `${data.signedUrl}${cacheKey ? `&v=${encodeURIComponent(cacheKey)}` : ''}`
      avatarUrlCache.set(avatar, { url, expiresAt: Date.now() + (url ? 23 : 1) * 60 * 60 * 1000 })
      return url
    })
    .catch(() => {
      avatarUrlCache.set(avatar, { url: null, expiresAt: Date.now() + 60_000 })
      return null
    })
    .finally(() => avatarUrlRequests.delete(avatar))
  avatarUrlRequests.set(avatar, request)
  return request
}

function Avatar({ profile, name, className, onClick }: { profile: Profile; name: string; className: string; onClick?: () => void }) {
  const [src, setSrc] = useState<string | null>(null)
  const fallback = name.trim().slice(0, 1).toUpperCase() || <UserRound size={16} />
  useEffect(() => {
    let active = true
    const avatar = profile.avatar_url
    if (!avatar) { setSrc(null); return () => { active = false } }
    resolveAvatarUrl(avatar).then(url => { if (active) setSrc(url) })
    return () => { active = false }
  }, [profile.avatar_url])
  const contents = src ? <img src={src} alt="" loading="lazy" decoding="async" /> : fallback
  return onClick && src
    ? <button type="button" className={`${className} avatar-image-button`} onClick={onClick} aria-label="View profile picture">{contents}</button>
    : <div className={className}>{contents}</div>
}

function ProfileMenu({ profile, name, email, onSignOut }: { profile: Profile; name: string; email: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!open) return
    const closeOnPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); triggerRef.current?.focus() } }
    window.addEventListener('pointerdown', closeOnPointerDown)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('pointerdown', closeOnPointerDown)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])
  const close = () => setOpen(false)
  return <div className="profile-menu-root" ref={rootRef}><button ref={triggerRef} type="button" className="profile-menu-trigger" aria-label={open ? 'Close account menu' : 'Open account menu'} aria-expanded={open} aria-controls="profile-menu-panel" aria-haspopup="true" onClick={() => setOpen(value => !value)}><Avatar profile={profile} name={name} className="avatar" /></button>{open && <section id="profile-menu-panel" className="profile-menu-popover" aria-label="Account menu"><NavLink to="/profile" className="profile-menu-identity" onClick={close}><Avatar profile={profile} name={name} className="avatar profile-menu-avatar" /><span><strong>{name}</strong><small>{email}</small></span></NavLink><div className="profile-menu-divider" /><nav className="profile-menu-actions" aria-label="Account actions"><NavLink to="/help" onClick={close}><CircleHelp size={18} />Help &amp; guides</NavLink><NavLink to="/profile" onClick={close}><UserRound size={18} />Profile</NavLink><NavLink to="/settings" onClick={close}><Settings2 size={18} />Settings</NavLink><button type="button" className="profile-menu-signout" onClick={() => { close(); onSignOut() }}><LogOut size={18} />Sign out</button></nav></section>}</div>
}

function ProfilePage({ profile, email, hasPasswordAuth, onProfileUpdated }: { profile: Profile; email: string; hasPasswordAuth: boolean; onProfileUpdated: (profile: Profile) => void }) {
  const navigate = useNavigate()
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [avatarError, setAvatarError] = useState('')
  const [avatarNotice, setAvatarNotice] = useState('')
  const [avatarPreviewOpen, setAvatarPreviewOpen] = useState(false)
  const [deleteStep, setDeleteStep] = useState<'confirm' | 'password' | 'password-setup' | null>(null)
  const [deletePassword, setDeletePassword] = useState('')
  const [showDeletePassword, setShowDeletePassword] = useState(false)
  const [deleteSetupSent, setDeleteSetupSent] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const fullName = [profile.first_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ')
  const initials = [profile.first_name, profile.last_name].filter(Boolean).map(part => part[0]).join('').toUpperCase()
  const changeAvailableAt = profile.avatar_updated_at ? new Date(new Date(profile.avatar_updated_at).getTime() + 15 * 86400000) : null
  const changeAllowed = !changeAvailableAt || changeAvailableAt.getTime() <= Date.now()
  useEffect(() => {
    if (!avatarPreviewOpen) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setAvatarPreviewOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [avatarPreviewOpen])
  const uploadAvatar = async (file?: File) => {
    if (!file || !supabase) return
    setAvatarError(''); setAvatarNotice('')
    if (!file.type.startsWith('image/')) { setAvatarError('Choose an image file.'); return }
    if (file.size > 25 * 1024 * 1024) { setAvatarError('The selected image must be 25 MB or smaller.'); return }
    if (!changeAllowed) { setAvatarError(`You can change your profile picture again on ${changeAvailableAt?.toLocaleDateString()}.`); return }
    setAvatarBusy(true)
    let bitmap: ImageBitmap | null = null
    let temporaryUrl: string | null = null
    try {
      let source: CanvasImageSource
      let width: number
      let height: number
      if (typeof createImageBitmap === 'function') {
        try { bitmap = await createImageBitmap(file) } catch { /* fall back to the browser image decoder */ }
      }
      if (bitmap) { source = bitmap; width = bitmap.width; height = bitmap.height }
      else {
        temporaryUrl = URL.createObjectURL(file)
        const image = new Image()
        image.src = temporaryUrl
        await image.decode()
        source = image; width = image.naturalWidth; height = image.naturalHeight
      }
      const edge = Math.min(width, height)
      if (!edge) throw new Error('The selected image could not be decoded. Choose a JPEG, PNG, or WebP image.')
      const canvas = document.createElement('canvas')
      canvas.width = 512; canvas.height = 512
      const context = canvas.getContext('2d')
      if (!context) throw new Error('This browser could not prepare the image. Try another browser or image.')
      context.drawImage(source, (width - edge) / 2, (height - edge) / 2, edge, edge, 0, 0, 512, 512)
      const encodeCanvas = (type: string, quality: number) => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image compression failed. Please try another image.')), type, quality))
      let compressed = await encodeCanvas('image/webp', 0.78)
      if (compressed.type !== 'image/webp') compressed = await encodeCanvas('image/jpeg', 0.82)
      if (!['image/webp', 'image/jpeg'].includes(compressed.type)) throw new Error('This browser could not encode the image. Try a JPEG, PNG, or WebP file.')
      if (compressed.size > 1_000_000) throw new Error('The compressed image is still too large. Choose a smaller image.')
      const extension = compressed.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${profile.id}/profile.${extension}`
      const { error: uploadError } = await supabase.storage.from('profile-avatars').upload(path, compressed, { contentType: compressed.type, upsert: true, cacheControl: '31536000' })
      if (uploadError) throw uploadError
      const versionedPath = `${path}?v=${Date.now()}`
      const { error: updateError } = await supabase.from('profiles').update({ avatar_url: versionedPath }).eq('id', profile.id)
      if (updateError) throw updateError
      let { data: updatedProfile, error: profileError } = await supabase.from('profiles').select('id,role,first_name,middle_name,last_name,student_number,is_active,avatar_url,avatar_updated_at').eq('id', profile.id).single()
      if (profileError?.code === '42703') ({ data: updatedProfile, error: profileError } = await supabase.from('profiles').select('id,role,first_name,middle_name,last_name,student_number,is_active,avatar_url').eq('id', profile.id).single())
      if (profileError || !updatedProfile) throw profileError ?? new Error('The picture uploaded but the profile did not refresh. Reload this page to see it.')
      onProfileUpdated({ ...updatedProfile, avatar_updated_at: updatedProfile.avatar_updated_at ?? new Date().toISOString() } as Profile)
      const savedFormat = compressed.type === 'image/webp' ? 'WebP' : 'JPEG'
      setAvatarNotice(`Profile picture updated (${(compressed.size / 1024).toFixed(0)} KB, ${savedFormat}).`)
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : 'The profile picture could not be uploaded.'
      setAvatarError(/row-level security|mime.*not allowed|mime type/i.test(reason)
        ? 'Supabase is still using the earlier avatar upload policy. Apply SQL step 57, then try again.'
        : reason)
    } finally {
      bitmap?.close()
      if (temporaryUrl) URL.revokeObjectURL(temporaryUrl)
      setAvatarBusy(false)
    }
  }
  const deleteAccount = async () => {
    if (!supabase || !deletePassword) return
    setDeleteBusy(true); setDeleteError('')
    const { error: requestError } = await supabase.functions.invoke('delete-account', { body: { password: deletePassword } })
    if (requestError) {
      let message = requestError.message
      try {
        const response = (requestError as typeof requestError & { context?: Response }).context
        const body = response ? await response.clone().json() as { error?: string } : null
        if (body?.error) message = body.error
        else if (/404|not found/i.test(message)) message = 'The delete-account Edge Function is not deployed yet. Apply SQL step 40, then deploy the function.'
      } catch { /* retain the SDK error message */ }
      setDeleteError(message); setDeleteBusy(false); return
    }
    const appWindow = window as Window & { __quorviaSigningOut?: boolean }
    appWindow.__quorviaSigningOut = true
    await supabase.auth.signOut({ scope: 'local' })
    navigate('/login', { replace: true })
    appWindow.__quorviaSigningOut = false
  }
  const sendDeletePasswordSetup = async () => {
    if (!supabase || !email) return
    setDeleteBusy(true); setDeleteError(''); setDeleteSetupSent(false)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
    setDeleteBusy(false)
    if (resetError) setDeleteError(resetError.message)
    else setDeleteSetupSent(true)
  }
  return <div className="page-content"><div className="welcome-row"><div><div className="eyebrow eyebrow-dark">YOUR ACCOUNT</div><h1>Profile</h1><p>Your account details and role information.</p></div></div><section className="panel profile-page-card"><div className="profile-page-heading"><Avatar profile={profile} name={initials || fullName} className="profile-page-avatar" onClick={() => setAvatarPreviewOpen(true)} /><div><span className="section-kicker">QUORVIA ACCOUNT</span><h2>{fullName || 'Account profile'}</h2><span className="profile-role-badge">{profile.role.replace('_', ' ')}</span></div></div><div className="profile-page-details"><div><span>FIRST NAME</span><strong>{profile.first_name || '—'}</strong></div><div><span>MIDDLE NAME</span><strong>{profile.middle_name || 'Not provided'}</strong></div><div><span>LAST NAME</span><strong>{profile.last_name || '—'}</strong></div>{profile.role === 'student' && <div><span>STUDENT ID</span><strong>{profile.student_number || 'Not provided'}</strong></div>}<div><span>EMAIL</span><strong>{email || 'Not provided'}</strong></div><div><span>ACCOUNT STATUS</span><strong className="profile-active-status">Active</strong></div></div></section>
    {avatarPreviewOpen && profile.avatar_url && <div className="profile-image-preview" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setAvatarPreviewOpen(false) }}><section className="profile-image-preview-card" role="dialog" aria-modal="true" aria-label="Profile picture preview"><button type="button" className="profile-image-preview-close" aria-label="Close image preview" onClick={() => setAvatarPreviewOpen(false)}>×</button><Avatar profile={profile} name={fullName || initials} className="profile-image-preview-avatar" /></section></div>}
    <section className="panel profile-security-panel"><span className="profile-security-icon"><KeyRound size={18} /></span><div className="profile-security-copy"><span className="section-kicker">ACCOUNT SECURITY</span><h2>Password</h2><p>{hasPasswordAuth ? 'Update your sign-in password and keep your account secure.' : 'Set a password to add email and password sign-in to your account.'}</p></div><NavLink to="/settings" className="profile-security-link">{hasPasswordAuth ? 'Change password' : 'Set a password'} <ArrowRight size={15} /></NavLink></section>
    <section className="panel profile-picture-panel"><div className="profile-picture-copy"><span className="section-kicker">PROFILE PHOTO</span><h2>Your profile picture</h2><p>Upload a photo up to 25 MB. Quorvia crops and compresses it to a 512 px WebP image when supported, or JPEG on browsers that cannot encode WebP.</p>{changeAvailableAt && <small>{changeAllowed ? 'You may update your picture now.' : `Next change available ${changeAvailableAt.toLocaleDateString()}`}</small>}</div><label className={`profile-picture-upload ${!changeAllowed || avatarBusy ? 'disabled' : ''}`}><Camera size={16} /><span>{avatarBusy ? 'Compressing and uploading…' : profile.avatar_url ? 'Change picture' : 'Upload picture'}</span><input type="file" accept="image/*" disabled={!changeAllowed || avatarBusy} onChange={event => { void uploadAvatar(event.target.files?.[0]); event.currentTarget.value = '' }} /></label>{avatarError && <p className="profile-picture-message error" role="alert">{avatarError}</p>}{avatarNotice && <p className="profile-picture-message success" role="status">{avatarNotice}</p>}</section><section className="profile-delete-section"><div><span className="section-kicker">DANGER ZONE</span><h2>Delete account</h2><p>Permanently delete your Quorvia account and associated data. If you teach classes, their classwork, submissions, attendance, and grades will also be deleted.</p></div><button type="button" className="profile-delete-button" onClick={() => { setDeleteError(''); setDeletePassword(''); setShowDeletePassword(false); setDeleteStep('confirm') }}><Trash2 size={15} /> Delete account</button></section>
    {deleteStep && <div className="profile-delete-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !deleteBusy) { setDeleteStep(null); setDeletePassword(''); setShowDeletePassword(false); setDeleteError('') } }}><section className="profile-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-account-title" aria-describedby="delete-account-description"><div className="profile-delete-icon"><ShieldAlert size={22} /></div>{deleteStep === 'confirm' ? <><h2 id="delete-account-title">Are you sure you want to delete your account?</h2><p id="delete-account-description">This action is permanent. Your profile, account files, and personal records will be deleted. Classes you own and their attached records will also be removed.</p><div className="profile-delete-actions"><button type="button" className="profile-delete-cancel" onClick={() => setDeleteStep(null)}>No, keep my account</button><button type="button" className="profile-delete-confirm" onClick={() => { setDeleteError(''); setDeleteSetupSent(false); setDeleteStep(hasPasswordAuth ? 'password' : 'password-setup') }}>Yes, continue</button></div></> : deleteStep === 'password-setup' ? <><h2 id="delete-account-title">Set a Quorvia password first</h2><p id="delete-account-description">This account signs in with Google and doesn’t have a Quorvia password yet. Set one using the secure email link, then return here to confirm account deletion.</p>{deleteSetupSent ? <div className="form-success" role="status">Password setup link sent to {email}. Open it, set a password, then return to Profile and start deletion again.</div> : <button type="button" className="profile-delete-confirm profile-delete-send-link" disabled={deleteBusy || !email} onClick={() => void sendDeletePasswordSetup()}><Mail size={16} /> {deleteBusy ? 'Sending link…' : 'Email me a password setup link'}</button>}{deleteError && <div className="profile-delete-error" role="alert">{deleteError}</div>}<div className="profile-delete-actions"><button type="button" className="profile-delete-cancel" disabled={deleteBusy} onClick={() => { setDeleteError(''); setDeleteSetupSent(false); setDeleteStep('confirm') }}>Back</button><button type="button" className="profile-delete-cancel" disabled={deleteBusy} onClick={() => setDeleteStep(null)}>Close</button></div></> : <><h2 id="delete-account-title">Confirm your password</h2><p id="delete-account-description">Enter your current account password to permanently delete this account.</p><label className="profile-delete-password"><span>Password</span><span className="profile-delete-password-input"><KeyRound size={16} /><input type={showDeletePassword ? "text" : "password"} autoComplete="current-password" value={deletePassword} onChange={event => setDeletePassword(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void deleteAccount() }} autoFocus /><button type="button" className="profile-delete-password-toggle" aria-label={showDeletePassword ? "Hide password" : "Show password"} aria-pressed={showDeletePassword} onClick={() => setShowDeletePassword(value => !value)}>{showDeletePassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span></label>{deleteError && <div className="profile-delete-error" role="alert">{deleteError}</div>}<div className="profile-delete-actions"><button type="button" className="profile-delete-cancel" disabled={deleteBusy} onClick={() => { setDeleteError(''); setDeletePassword(''); setShowDeletePassword(false); setDeleteStep('confirm') }}>Back</button><button type="button" className="profile-delete-confirm" disabled={deleteBusy || !deletePassword} onClick={() => void deleteAccount()}>{deleteBusy ? 'Deleting…' : 'Delete my account'}</button></div></>}</section></div>}
  </div>
}

function Dashboard({ profile, name, email }: { profile: Profile; name: string; email: string }) {
  const [classCount, setClassCount] = useState<number | null>(null)
  const [loadError, setLoadError] = useState('')
  const [studentRetry, setStudentRetry] = useState(0)
  useEffect(() => {
    const client = supabase
    if (!client || profile.role !== 'student') return
    let active = true
    let refreshing = false
    let queued = false
    let refreshTimer: number | undefined
    const loadClassCount = async () => {
      if (refreshing) { queued = true; return }
      refreshing = true
      try {
        const { count, error } = await client.from('classes').select('id', { count: 'exact', head: true })
        if (!active) return
        if (error) throw error
        setClassCount(count ?? 0)
        setLoadError('')
      } catch (failure) {
        if (active) setLoadError(failure instanceof Error ? failure.message : 'Could not load your classes.')
      } finally {
        refreshing = false
        if (active && queued) { queued = false; scheduleRefresh() }
      }
    }
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => { void loadClassCount() }, 180)
    }
    const channel = client.channel(`student-dashboard-enrollments-${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'class_enrollments', filter: `student_id=eq.${profile.id}` }, scheduleRefresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'class_enrollments', filter: `student_id=eq.${profile.id}` }, scheduleRefresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') scheduleRefresh() })
    window.addEventListener('focus', scheduleRefresh)
    void loadClassCount()
    return () => { active = false; window.clearTimeout(refreshTimer); window.removeEventListener('focus', scheduleRefresh); void client.removeChannel(channel) }
  }, [profile.id, profile.role, studentRetry])
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'
  if (profile.role === 'super_admin') return <AdminOverview name={name} email={email} greeting={greeting} />
  if (profile.role === 'teacher') return <TeacherDashboard userId={profile.id} name={name} />
  const isStudent = profile.role === 'student'
  return <div className="page-content">
    {isStudent ? <section className="student-welcome-hero"><div className="student-welcome-copy"><div className="student-hero-kicker"><span /> STUDENT DASHBOARD</div><h1>{greeting}, <strong>{name.split(' ')[0]}</strong></h1><p>Your learning space is ready. What would you like to work on today?</p><div className="student-hero-actions"><NavLink to="/classes" className="student-hero-button">View my classes <ArrowRight size={16} /></NavLink><span className="student-date-pill"><CalendarDays size={15} />{new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</span></div></div></section> : <div className="welcome-row"><div><div className="eyebrow eyebrow-dark">YOUR QUORVIA WORKSPACE</div><h1>{greeting}, {name.split(' ')[0]}<span className="wave">&#10033;</span></h1><p>Your academic space is ready. Here is a clear view of where things stand.</p></div><div className="date-card"><CalendarDays size={18} /><div><span>TODAY</span><b>{new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date())}</b></div></div></div>}
    {isStudent && <nav className="student-dashboard-shortcuts" aria-label="Quick access"><NavLink to="/classes"><BookOpen size={17} /><span>My classes</span><ArrowRight size={14} /></NavLink><NavLink to="/take-exam"><ClipboardCheck size={17} /><span>Take exam</span><ArrowRight size={14} /></NavLink><NavLink to="/calendar"><CalendarDays size={17} /><span>Calendar</span><ArrowRight size={14} /></NavLink><NavLink to="/reports"><ChartNoAxesCombined size={17} /><span>Academic records</span><ArrowRight size={14} /></NavLink></nav>}
    <div className={isStudent ? 'stat-grid student-stat-grid' : 'stat-grid'}>
      <div className="stat-card"><div className="stat-top"><span>MY CLASSES</span><div className="stat-icon indigo"><BookOpen size={18} /></div></div><strong>{classCount === null ? loadError ? '—' : '...' : classCount}</strong><p>{isStudent ? 'Classes you are enrolled in' : 'Classes in your workspace'}</p><NavLink to="/classes" className="card-link">View classes <ArrowRight size={15} /></NavLink></div>
      <div className="stat-card stat-card-soft"><div className="stat-top"><span>ACCOUNT TYPE</span><div className="stat-icon violet"><Users size={18} /></div></div><strong className="role-value">{profile.role.replace('_', ' ')}</strong></div>
      {!isStudent && <div className="stat-card stat-card-dark"><div className="stat-top"><span>WORKSPACE STATUS</span><div className="stat-icon dark-icon"><Settings2 size={18} /></div></div><strong className="connected-value"><i /> Connected</strong><p>Secure link to your Supabase project</p><div className="card-foot-note">Your data is up to date</div></div>}
    </div>
    {loadError && <div className="student-dashboard-load-error" role="alert"><span>Could not load your class total. Check your connection and retry.</span><button type="button" onClick={() => setStudentRetry(value => value + 1)} aria-label="Retry loading class total"><RefreshCw size={14} /> Try again</button></div>}
    <div className={isStudent ? 'dashboard-lower student-dashboard-lower' : 'dashboard-lower'}>
      {isStudent ? <section className="student-next-panel"><div className="student-next-icon"><BookOpen size={20} /></div><div className="student-next-copy"><span className="section-kicker">MY LEARNING SPACE</span><h2>{classCount === 0 ? 'Join a class to get started' : 'Your classes, all in one place'}</h2><p>{classCount === null ? 'Loading your class information...' : classCount === 0 ? 'Use the class code from your teacher to join and see your coursework.' : `${classCount} ${classCount === 1 ? 'class' : 'classes'} available. Open your classes to view updates, assignments, and quizzes.`}</p></div><NavLink to="/classes" className="student-next-link">{classCount === 0 ? 'Join a class' : 'Open classes'} <ArrowRight size={16} /></NavLink></section> : <section className="panel next-panel"><div className="panel-heading"><div><span className="section-kicker">GETTING STARTED</span><h2>Your learning space</h2></div><span className="panel-mark"><GraduationCap size={19} /></span></div><p className="panel-description">Quorvia brings your classes and academic tools together. Your available classes will appear here as your workspace grows.</p><NavLink to="/classes" className="button button-secondary">Explore my classes <ArrowRight size={16} /></NavLink><div className="panel-decoration"><div /><div /><div /></div></section>}
      {!isStudent && <section className="panel checklist-panel"><div className="panel-heading"><div><span className="section-kicker">ACCOUNT</span><h2>Profile overview</h2></div><div className="profile-large">{name.slice(0, 1).toUpperCase()}</div></div><div className="profile-detail"><span>NAME</span><b>{name}</b></div><div className="profile-detail"><span>EMAIL</span><b>{email || 'No email available'}</b></div><div className="profile-detail"><span>ROLE</span><b className="role-pill">{profile.role.replace('_', ' ')}</b></div></section>}
    </div>
    {isStudent && <><StudentUpcomingWork userId={profile.id} /><StudentAttendanceSnapshot userId={profile.id} /><StudentAcademicSnapshot userId={profile.id} /></>}
  </div>
}

function AdminOverview({ name, email, greeting }: { name: string; email: string; greeting: string }) {
  const [stats, setStats] = useState({ teachers: 0, students: 0 })
  const [hasSnapshot, setHasSnapshot] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    const client = supabase
    if (!client) { setError('Quorvia is not connected to the school workspace.'); setLoading(false); return }
    let active = true
    let loadedOnce = false
    const load = async () => {
      if (!loadedOnce) setLoading(true)
      try {
        const [teachers, students] = await Promise.all([
          client.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'teacher'),
          client.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
        ])
        if (!active) return
        const failed = [teachers, students].find(result => result.error)
        if (failed?.error) throw failed.error
        setStats({ teachers: teachers.count ?? 0, students: students.count ?? 0 })
        setHasSnapshot(true)
        setError('')
        loadedOnce = true
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : 'Could not load account totals.')
      } finally {
        if (active) setLoading(false)
      }
    }
    window.addEventListener('focus', load)
    void load()
    return () => { active = false; window.removeEventListener('focus', load) }
  }, [])
  const value = (count: number) => loading && !hasSnapshot ? '…' : hasSnapshot ? count : '—'
  return <div className="page-content admin-overview">
    <section className="admin-overview-hero"><div><div className="eyebrow">SYSTEM OWNER WORKSPACE</div><h1>{greeting}, {name.split(' ')[0]}</h1><p>Manage Quorvia accounts and review system activity. Teachers manage their own subjects, classes, and grades.</p><span className="admin-overview-email"><ShieldCheck size={14} /> Signed in as {email}</span></div><NavLink to="/admin/users" className="admin-primary-link"><Users size={16} /> Manage accounts <ArrowRight size={15} /></NavLink></section>
    {error && <div className="inline-error" role="alert">Could not load the admin overview: {error}</div>}
    <div className="admin-overview-stats"><article><span>TEACHERS</span><strong>{value(stats.teachers)}</strong><small>Teacher accounts</small></article><article><span>STUDENTS</span><strong>{value(stats.students)}</strong><small>Student accounts</small></article></div>
    <div className="admin-overview-grid"><section className="admin-overview-section"><div className="section-kicker">SYSTEM MANAGEMENT</div><h2>Accounts and activity</h2><p>Manage access to the platform and review important events.</p><div className="admin-quick-links"><NavLink to="/admin/users"><Users size={19} /><span><strong>User accounts</strong><small>Invite teachers and review account access</small></span><ArrowRight size={16} /></NavLink><NavLink to="/admin/audit"><ClipboardList size={19} /><span><strong>Audit log</strong><small>Review important account and system events</small></span><ArrowRight size={16} /></NavLink></div></section><section className="admin-overview-section admin-overview-note"><span className="admin-note-mark"><ShieldCheck size={20} /></span><div className="section-kicker">ACCOUNT</div><h2>{name}</h2><p>{email || 'Email unavailable'}</p><NavLink to="/profile">View profile <ArrowRight size={14} /></NavLink></section></div>
  </div>
}
