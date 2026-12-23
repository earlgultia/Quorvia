import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardList, Clock3, FileText, GraduationCap, KeyRound, Plus, RefreshCw, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

type ClassItem = { id: string; name: string; section: string | null; grade_level: string | null; room: string | null; is_active: boolean }
type UpcomingAssessment = { id: string; class_id: string; title: string; activity_type: 'quiz' | 'exam'; opens_at: string; closes_at: string }
type UpcomingAssignment = { id: string; class_id: string; title: string; assigned_at: string; due_at: string }
type PendingClassRequests = { class_id: string; class_name: string; count: number }
type PendingReviewItem = { id: string; class_id: string; class_name: string; title: string; count: number; kind: 'assignment' | 'quiz' | 'exam-request' | 'locked-exam'; archived: boolean; first_attempt_id?: string; first_request_id?: string }
type WorkflowPrompt = { title: string; description: string; href: string; action: string }

export function TeacherDashboard({ userId, name }: { userId: string; name: string }) {
  const [classes, setClasses] = useState<ClassItem[]>([])
  const [upcoming, setUpcoming] = useState<UpcomingAssessment[]>([])
  const [upcomingAssignments, setUpcomingAssignments] = useState<UpcomingAssignment[]>([])
  const [upcomingAssessmentCount, setUpcomingAssessmentCount] = useState<number | null>(null)
  const [openAssessmentCount, setOpenAssessmentCount] = useState<number | null>(null)
  const [studentCount, setStudentCount] = useState<number | null>(null)
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [pendingClasses, setPendingClasses] = useState<PendingClassRequests[]>([])
  const [reviewItems, setReviewItems] = useState<PendingReviewItem[]>([])
  const [workflowPrompt, setWorkflowPrompt] = useState<WorkflowPrompt | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [hasSnapshot, setHasSnapshot] = useState(false)
  const [error, setError] = useState('')
  const refreshDashboard = useRef<(() => void) | null>(null)
  const greeting = useMemo(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  }, [])
  const today = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())

  useEffect(() => {
    if (!supabase) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    const client = supabase
    let active = true
    let classIdsForRealtime = new Set<string>()
    let assignmentIdsForRealtime = new Set<string>()
    let quizIdsForRealtime = new Set<string>()
    let refreshTimer: number | undefined
    let scheduleCheckTimer: number | undefined
    let refreshing = false
    let refreshQueued = false
    const load = async (showLoading = false) => {
      if (showLoading) setLoading(true)
      setError('')
      const { data, error: classError } = await client.from('classes')
        .select('id,name,section,grade_level,room,is_active').eq('teacher_id', userId).order('name')
      if (!active) return
      if (classError) {
        setError(classError.message)
        setLoading(false)
        return
      }
      const classRows = (data ?? []) as ClassItem[]
      const classIds = classRows.map(item => item.id)
      if (!classIds.length) {
        setClasses(classRows)
        classIdsForRealtime = new Set()
        assignmentIdsForRealtime = new Set()
        quizIdsForRealtime = new Set()
        setUpcoming([]); setUpcomingAssignments([]); setUpcomingAssessmentCount(0); setOpenAssessmentCount(0); setStudentCount(0); setPendingCount(0); setPendingClasses([]); setReviewItems([]); setWorkflowPrompt(null); setLoading(false)
        setHasSnapshot(true)
        return
      }
      const now = new Date().toISOString()
      const [enrolled, pending, assessments, openAssessments, assignmentRows, upcomingAssignmentRows, quizRows] = await Promise.all([
        client.from('class_enrollments').select('id', { count: 'exact', head: true }).in('class_id', classIds).eq('status', 'enrolled'),
        client.from('class_enrollments').select('class_id').in('class_id', classIds).eq('status', 'pending'),
        client.from('quizzes').select('id,class_id,title,activity_type,opens_at,closes_at', { count: 'exact' }).in('class_id', classIds)
          .not('published_at', 'is', null).is('archived_at', null).gt('closes_at', now).order('opens_at').limit(5),
        client.from('quizzes').select('id', { count: 'exact', head: true }).in('class_id', classIds)
          .not('published_at', 'is', null).is('archived_at', null).lte('opens_at', now).gt('closes_at', now),
        client.from('assignments').select('id,class_id,title,published_at,archived_at').in('class_id', classIds),
        client.from('assignments').select('id,class_id,title,assigned_at,due_at').in('class_id', classIds)
          .not('published_at', 'is', null).is('archived_at', null).gt('due_at', now).order('due_at').limit(5),
        client.from('quizzes').select('id,class_id,title,published_at,archived_at').in('class_id', classIds),
      ])
      if (!active) return
      const failure = enrolled.error || pending.error || assessments.error || openAssessments.error || assignmentRows.error || upcomingAssignmentRows.error || quizRows.error
      // Keep the last complete dashboard snapshot if one query failed. Replacing
      // failed counts with zero makes a temporary network error look like real data.
      if (failure) { setError(failure.message); setLoading(false); return }
      const requestCounts = new Map<string, number>()
      for (const row of pending.data ?? []) requestCounts.set(row.class_id, (requestCounts.get(row.class_id) ?? 0) + 1)
      const classNames = new Map(classRows.map(item => [item.id, item.name]))
      const groupedRequests = [...requestCounts].map(([classId, count]) => ({ class_id: classId, class_name: classNames.get(classId) ?? 'Class', count }))
        .sort((a, b) => b.count - a.count || a.class_name.localeCompare(b.class_name))
      const assignmentIds = (assignmentRows.data ?? []).map(row => row.id)
      const quizIds = (quizRows.data ?? []).map(row => row.id)
      const hasAvailableClasswork = (assignmentRows.data ?? []).some(row => row.published_at && !row.archived_at)
        || (quizRows.data ?? []).some(row => row.published_at && !row.archived_at)
      const firstActiveClass = classRows.find(item => item.is_active)
      let nextWorkflowPrompt: WorkflowPrompt | null = null
      if ((pending.data?.length ?? 0) === 0 && (enrolled.count ?? 0) === 0 && firstActiveClass) nextWorkflowPrompt = {
        title: 'Next: invite students to your class',
        description: 'Share the class code so students can request to join. Review requests from the People tab.',
        href: `/classes/${firstActiveClass.id}?tab=people`,
        action: 'Open class roster',
      }
      else if ((pending.data?.length ?? 0) === 0 && !hasAvailableClasswork && firstActiveClass) nextWorkflowPrompt = {
        title: 'Next: make a class activity available',
        description: 'Publish a saved assignment, create a new activity, or reopen earlier work so students have something to complete.',
        href: `/classes/${firstActiveClass.id}?tab=classwork`,
        action: 'Open classwork',
      }
      const [assignmentSubmissions, quizAttempts, examRequests, lockedAttempts] = await Promise.all([
        assignmentIds.length ? client.from('assignment_submissions').select('assignment_id').in('assignment_id', assignmentIds).eq('status', 'submitted') : Promise.resolve({ data: [], error: null }),
        quizIds.length ? client.from('quiz_attempts').select('id,quiz_id').in('quiz_id', quizIds).eq('status', 'needs_grading').order('submitted_at', { ascending: true }) : Promise.resolve({ data: [], error: null }),
        client.from('missed_exam_requests').select('id,quiz_id,class_id').in('class_id', classIds).eq('status', 'pending').order('created_at', { ascending: true }),
        quizIds.length ? client.from('quiz_attempts').select('id,quiz_id').in('quiz_id', quizIds).not('proctor_locked_at', 'is', null).order('started_at', { ascending: true }) : Promise.resolve({ data: [], error: null }),
      ])
      if (!active) return
      if (assignmentSubmissions.error || quizAttempts.error || examRequests.error || lockedAttempts.error) {
        const accessReviewError = examRequests.error ?? lockedAttempts.error
        const missingRecoverySetup = Boolean(accessReviewError && ['42P01', '42703', 'PGRST202', 'PGRST205'].includes(accessReviewError.code ?? ''))
        setError(missingRecoverySetup
          ? 'Apply Supabase SQL step 79 to enable missed-exam requests and locked-attempt review.'
          : assignmentSubmissions.error?.message ?? quizAttempts.error?.message ?? accessReviewError?.message ?? 'Could not load pending teacher review work.')
        setLoading(false)
        return
      }
      const assignmentById = new Map((assignmentRows.data ?? []).map(row => [row.id, row]))
      const quizById = new Map((quizRows.data ?? []).map(row => [row.id, row]))
      const reviewCounts = new Map<string, { class_id: string; title: string; count: number; kind: 'assignment' | 'quiz'; archived: boolean }>()
      for (const row of assignmentSubmissions.data ?? []) {
        const assignment = assignmentById.get(row.assignment_id)
        if (assignment) { const item = reviewCounts.get(`assignment:${row.assignment_id}`) ?? { class_id: assignment.class_id, title: assignment.title, count: 0, kind: 'assignment' as const, archived: Boolean(assignment.archived_at) }; item.count += 1; reviewCounts.set(`assignment:${row.assignment_id}`, item) }
      }
      for (const row of quizAttempts.data ?? []) {
        const quiz = quizById.get(row.quiz_id)
        if (quiz) { const item = reviewCounts.get(`quiz:${row.quiz_id}`) ?? { class_id: quiz.class_id, title: quiz.title, count: 0, kind: 'quiz' as const, archived: Boolean(quiz.archived_at), first_attempt_id: row.id }; item.count += 1; reviewCounts.set(`quiz:${row.quiz_id}`, item) }
      }
      const accessReviewCounts = new Map<string, { quiz_id: string; class_id: string; title: string; count: number; kind: 'exam-request' | 'locked-exam'; archived: boolean; first_request_id?: string; first_attempt_id?: string }>()
      for (const row of examRequests.data ?? []) {
        const quiz = quizById.get(row.quiz_id)
        if (quiz) { const key = `exam-request:${row.quiz_id}`; const item = accessReviewCounts.get(key) ?? { quiz_id: row.quiz_id, class_id: row.class_id, title: quiz.title, count: 0, kind: 'exam-request' as const, archived: Boolean(quiz.archived_at), first_request_id: row.id }; item.count += 1; accessReviewCounts.set(key, item) }
      }
      for (const row of lockedAttempts.data ?? []) {
        const quiz = quizById.get(row.quiz_id)
        if (quiz) { const key = `locked-exam:${row.quiz_id}`; const item = accessReviewCounts.get(key) ?? { quiz_id: row.quiz_id, class_id: quiz.class_id, title: quiz.title, count: 0, kind: 'locked-exam' as const, archived: Boolean(quiz.archived_at), first_attempt_id: row.id }; item.count += 1; accessReviewCounts.set(key, item) }
      }
      const nextReviewItems = [
        ...[...reviewCounts].map(([key, item]) => ({ id: key.slice(key.indexOf(':') + 1), ...item, class_name: classNames.get(item.class_id) ?? 'Class' })),
        ...[...accessReviewCounts].map(([, item]) => ({ id: item.quiz_id, ...item, class_name: classNames.get(item.class_id) ?? 'Class' })),
      ].sort((a, b) => {
        const priority = (kind: PendingReviewItem['kind']) => kind === 'locked-exam' ? 0 : kind === 'exam-request' ? 1 : kind === 'quiz' ? 2 : 3
        return priority(a.kind) - priority(b.kind) || b.count - a.count || a.class_name.localeCompare(b.class_name) || a.title.localeCompare(b.title)
      })
      setClasses(classRows)
      classIdsForRealtime = new Set(classIds)
      assignmentIdsForRealtime = new Set(assignmentIds)
      quizIdsForRealtime = new Set(quizIds)
      setStudentCount(enrolled.count ?? 0)
      setPendingCount(pending.data?.length ?? 0)
      setPendingClasses(groupedRequests)
      setUpcomingAssessmentCount(assessments.count ?? 0)
      setOpenAssessmentCount(openAssessments.count ?? 0)
      setUpcomingAssignments((upcomingAssignmentRows.data ?? []) as UpcomingAssignment[])
      setWorkflowPrompt(nextWorkflowPrompt)
      setReviewItems(nextReviewItems)
      setUpcoming((assessments.data ?? []) as UpcomingAssessment[])
      setHasSnapshot(true)
      setLoading(false)
    }
    const refresh = (showLoading = false) => {
      if (refreshing) { refreshQueued = true; return }
      refreshing = true
      setRefreshing(true)
      void load(showLoading).catch(loadError => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load teacher dashboard updates.')
          setLoading(false)
        }
      }).finally(() => {
        refreshing = false
        if (active) setRefreshing(false)
        if (refreshQueued && active) { refreshQueued = false; refresh() }
      })
    }
    refreshDashboard.current = () => refresh()
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => refresh(), 220)
    }
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') scheduleRefresh() }
    const channel = client.channel(`teacher-dashboard-work-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'classes', filter: `teacher_id=eq.${userId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_enrollments' }, payload => {
        const classId = ((payload.new as { class_id?: string }).class_id ?? (payload.old as { class_id?: string }).class_id)
        if (classId && classIdsForRealtime.has(classId)) scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments' }, payload => {
        const classId = ((payload.new as { class_id?: string }).class_id ?? (payload.old as { class_id?: string }).class_id)
        if (classId && classIdsForRealtime.has(classId)) scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assignment_submissions' }, payload => {
        const assignmentId = ((payload.new as { assignment_id?: string }).assignment_id ?? (payload.old as { assignment_id?: string }).assignment_id)
        if (assignmentId && assignmentIdsForRealtime.has(assignmentId)) scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_attempts' }, payload => {
        const quizId = ((payload.new as { quiz_id?: string }).quiz_id ?? (payload.old as { quiz_id?: string }).quiz_id)
        if (quizId && quizIdsForRealtime.has(quizId)) scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missed_exam_requests' }, payload => {
        const classId = ((payload.new as { class_id?: string }).class_id ?? (payload.old as { class_id?: string }).class_id)
        if (classId && classIdsForRealtime.has(classId)) scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quizzes' }, payload => {
        const classId = ((payload.new as { class_id?: string }).class_id ?? (payload.old as { class_id?: string }).class_id)
        if (classId && classIdsForRealtime.has(classId)) scheduleRefresh()
      })
      .subscribe()
    scheduleCheckTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') scheduleRefresh()
    }, 60_000)
    window.addEventListener('focus', scheduleRefresh)
    window.addEventListener('pageshow', scheduleRefresh)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    refresh(true)
    return () => {
      active = false
      window.clearTimeout(refreshTimer)
      window.clearInterval(scheduleCheckTimer)
      window.removeEventListener('focus', scheduleRefresh)
      window.removeEventListener('pageshow', scheduleRefresh)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      refreshDashboard.current = null
      void client.removeChannel(channel)
    }
  }, [userId])

  const classNames = new Map(classes.map(item => [item.id, item.name]))
  const activeClasses = classes.filter(item => item.is_active)
  const openAssessments = openAssessmentCount ?? 0
  const reviewHref = (item: PendingReviewItem) => {
    if (item.kind === 'assignment') return `/classes/${item.class_id}?tab=classwork&focus=assignment-review&assignment=${item.id}${item.archived ? '&archived=true' : ''}`
    if (item.kind === 'exam-request') return `/classes/${item.class_id}?tab=classwork&focus=exam-request&request=${item.first_request_id ?? ''}${item.archived ? '&archived=true' : ''}`
    return `/classes/${item.class_id}?tab=classwork&focus=quiz-review&quiz=${item.id}${item.first_attempt_id ? `&attempt=${item.first_attempt_id}` : ''}${item.archived ? '&archived=true' : ''}`
  }

  return <div className="page-content teacher-dashboard">
    <section className="teacher-dashboard-hero">
      <div className="teacher-dashboard-hero-copy">
        <span className="teacher-dashboard-kicker"><span /> TEACHER WORKSPACE</span>
        <h1>{greeting}, <strong>{name.split(' ')[0]}</strong></h1>
        <p>Your classes, student activity, and upcoming assessments at a glance.</p>
        <div className="teacher-dashboard-hero-actions">
          <Link to="/classes" className="teacher-dashboard-primary"><Plus size={16} /> Manage my classes <ArrowRight size={15} /></Link>
          <Link to="/calendar" className="teacher-dashboard-secondary"><CalendarDays size={15} /> Open calendar</Link>
        </div>
      </div>
      <div className="teacher-dashboard-date"><CalendarDays size={17} /><span><small>TODAY</small><strong>{today}</strong></span></div>
      <div className="teacher-dashboard-orbit" aria-hidden="true"><div /><div /><GraduationCap /></div>
    </section>

    {error && <div className="teacher-dashboard-error" role="alert"><span>{error.startsWith('Apply Supabase SQL step 79') ? error : 'Could not load all teacher dashboard data. Check your connection, then retry.'}</span><button type="button" onClick={() => refreshDashboard.current?.()} disabled={loading || refreshing}><RefreshCw size={14} />{refreshing ? 'Refreshing…' : 'Retry'}</button></div>}

    {!loading && workflowPrompt && <section className="teacher-workflow-prompt" aria-label="Next setup step"><span className="teacher-workflow-prompt-icon"><ArrowRight size={17} /></span><div><span className="section-kicker">YOUR NEXT STEP</span><h2>{workflowPrompt.title}</h2><p>{workflowPrompt.description}</p></div><Link to={workflowPrompt.href}>{workflowPrompt.action}<ArrowRight size={14} /></Link></section>}

    <section className="teacher-dashboard-stats" aria-label="Teaching overview">
      <article className="teacher-dashboard-stat"><span className="teacher-stat-icon maroon"><BookOpen size={17} /></span><div><small>ACTIVE CLASSES</small><strong>{loading || !hasSnapshot ? '—' : activeClasses.length}</strong><span>{classes.length === 1 ? 'class assigned' : 'classes assigned'}</span></div><Link to="/classes" aria-label="View classes"><ArrowUpRight size={16} /></Link></article>
      <article className="teacher-dashboard-stat"><span className="teacher-stat-icon gold"><UsersRound size={17} /></span><div><small>ENROLLED STUDENTS</small><strong>{loading || !hasSnapshot || studentCount === null ? '—' : studentCount}</strong><span>Across your classes</span></div><Link to="/classes" aria-label="View class rosters"><ArrowUpRight size={16} /></Link></article>
      <article className={`teacher-dashboard-stat ${pendingCount ? 'teacher-stat-attention' : ''}`}><span className="teacher-stat-icon rose"><ClipboardList size={17} /></span><div><small>JOIN REQUESTS</small><strong>{loading || pendingCount === null ? '—' : pendingCount}</strong><span>{pendingCount === null ? 'Temporarily unavailable' : pendingCount ? 'Waiting for your review' : 'All caught up'}</span></div><Link to="/classes" aria-label="Review class requests"><ArrowUpRight size={16} /></Link></article>
      <article className="teacher-dashboard-stat"><span className="teacher-stat-icon green"><Activity size={17} /></span><div><small>OPEN ASSESSMENTS</small><strong>{loading || !hasSnapshot || openAssessmentCount === null ? '—' : openAssessments}</strong><span>{hasSnapshot ? upcomingAssessmentCount ?? 0 : '—'} upcoming in total</span></div><Link to="/classes" aria-label="Open classes and assessments"><ArrowUpRight size={16} /></Link></article>
    </section>

    {pendingClasses.length > 0 && <section className="teacher-dashboard-panel teacher-pending-panel"><header className="teacher-dashboard-panel-heading"><div><span>NEEDS YOUR ATTENTION</span><h2>Join requests</h2><p>{pendingCount} student {pendingCount === 1 ? 'request' : 'requests'} across {pendingClasses.length} {pendingClasses.length === 1 ? 'class' : 'classes'}.</p></div><span className="teacher-assessment-heading-icon"><ClipboardList size={18} /></span></header><div className="teacher-dashboard-class-list">{pendingClasses.map(item => <Link to={`/classes/${item.class_id}?tab=people`} className="teacher-dashboard-class" key={item.class_id}><span className="teacher-class-icon"><UsersRound size={17} /></span><span className="teacher-class-copy"><strong>{item.class_name}</strong><small>{item.count} student {item.count === 1 ? 'request' : 'requests'} awaiting review</small></span><span className="teacher-class-status is-active">Review</span><ArrowRight className="teacher-class-arrow" size={16} /></Link>)}</div></section>}

    {(reviewItems.length > 0 || (!loading && hasSnapshot && !error)) && <section className="teacher-dashboard-panel teacher-pending-panel">
      <header className="teacher-dashboard-panel-heading"><div><span>TEACHER REVIEW QUEUE</span><h2>Work awaiting review</h2><p>{reviewItems.length ? 'Open an item to review or resolve it.' : 'Assignment and assessment submissions are up to date.'}</p></div><span className="teacher-assessment-heading-icon"><ClipboardList size={18} /></span></header>
      {reviewItems.length > 0 ? <div className="teacher-dashboard-class-list">{reviewItems.map(item => <Link to={reviewHref(item)} className="teacher-review-class-row teacher-review-item-link" key={`${item.kind}:${item.id}`}>
        <span className="teacher-class-icon">{item.kind === 'assignment' ? <FileText size={17} /> : item.kind === 'locked-exam' ? <KeyRound size={17} /> : <BookOpen size={17} />}</span>
        <span className="teacher-class-copy"><strong>{item.title}</strong><small>{item.class_name} · {item.kind === 'assignment' ? 'Assignment' : item.kind === 'exam-request' ? 'Missed exam request' : item.kind === 'locked-exam' ? 'Locked exam attempt' : 'Quiz or exam'}</small></span>
        <span className="teacher-class-status is-active">{item.count} {item.kind === 'exam-request' ? `request${item.count === 1 ? '' : 's'}` : item.kind === 'locked-exam' ? `locked attempt${item.count === 1 ? '' : 's'}` : 'to review'} <ArrowRight size={12} /></span>
      </Link>)}</div> : <div className="teacher-dashboard-empty teacher-review-clear"><span><ClipboardList size={19} /></span><strong>All caught up</strong><p>New grading work, missed exam requests, or locked attempts will appear here.</p></div>}
    </section>}

    <div className="teacher-dashboard-content">
      <section className="teacher-dashboard-panel teacher-classes-panel">
        <header className="teacher-dashboard-panel-heading"><div><span>YOUR TEACHING</span><h2>My classes</h2><p>Open a class to manage lessons and student work.</p></div><Link to="/classes" className="teacher-panel-link">All classes <ArrowRight size={14} /></Link></header>
        {loading ? <div className="teacher-dashboard-skeleton" aria-label="Loading classes"><i /><i /><i /></div> : !hasSnapshot ? <div className="teacher-dashboard-empty"><span><BookOpen size={19} /></span><strong>Class list unavailable</strong><p>We couldn’t refresh your classes. Your current data will remain visible after a successful retry.</p></div> : classes.length ? <div className="teacher-dashboard-class-list">{classes.slice(0, 4).map(item => <Link to={`/classes/${item.id}`} className="teacher-dashboard-class" key={item.id}><span className="teacher-class-icon"><BookOpen size={17} /></span><span className="teacher-class-copy"><strong>{item.name}</strong><small>{[item.grade_level, item.section && `Section ${item.section}`, item.room && `Room ${item.room}`].filter(Boolean).join(' · ') || 'Class workspace'}</small></span><span className={`teacher-class-status ${item.is_active ? 'is-active' : ''}`}>{item.is_active ? 'Active' : 'Inactive'}</span><ArrowRight className="teacher-class-arrow" size={16} /></Link>)}</div> : <div className="teacher-dashboard-empty"><span><BookOpen size={19} /></span><strong>Set up your teaching space</strong><p>Add a subject, then create a class and share its enrollment code with your students.</p><div className="teacher-dashboard-empty-actions"><Link to="/subjects">Add a subject <ArrowRight size={14} /></Link><Link to="/classes">Create a class <ArrowRight size={14} /></Link></div></div>}
        {classes.length > 4 && <Link to="/classes" className="teacher-dashboard-more">View {classes.length - 4} more classes <ArrowRight size={14} /></Link>}
      </section>

      <section className="teacher-dashboard-panel teacher-assessments-panel">
        <header className="teacher-dashboard-panel-heading"><div><span>PLAN AHEAD</span><h2>Upcoming assessments</h2><p>Published quizzes and exams in your classes.</p></div><span className="teacher-assessment-heading-icon"><ChartNoAxesCombined size={18} /></span></header>
        {loading ? <div className="teacher-dashboard-skeleton" aria-label="Loading assessments"><i /><i /><i /></div> : !hasSnapshot ? <div className="teacher-dashboard-empty teacher-assessment-empty"><span><CalendarDays size={19} /></span><strong>Assessment list unavailable</strong><p>We couldn’t load the current list. Try again when your connection is stable.</p></div> : upcoming.length ? <div className="teacher-assessment-list">{upcoming.slice(0, 4).map(item => { const opensAt = new Date(item.opens_at); const isScheduled = opensAt.getTime() > Date.now(); return <Link to={`/classes/${item.class_id}?tab=classwork&focus=assessment-published&quiz=${item.id}`} className="teacher-assessment-item" key={item.id}><span className={`teacher-assessment-type ${item.activity_type}`}>{item.activity_type === 'exam' ? 'EXAM' : 'QUIZ'}</span><span className="teacher-assessment-copy"><strong>{item.title}</strong><small>{classNames.get(item.class_id) ?? 'Class'} · {isScheduled ? 'Opens ' + opensAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Open now'}</small></span><span className="teacher-assessment-close"><Clock3 size={13} /> Closes {new Date(item.closes_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span><ArrowRight className="teacher-class-arrow" size={15} /></Link>})}</div> : <div className="teacher-dashboard-empty teacher-assessment-empty"><span><CalendarDays size={19} /></span><strong>No upcoming assessments</strong><p>Published quizzes and exams will appear here as their dates approach.</p></div>}
        <Link to="/calendar" className="teacher-dashboard-more">View teaching calendar <ArrowRight size={14} /></Link>
      </section>

      <section className="teacher-dashboard-panel teacher-assessments-panel">
        <header className="teacher-dashboard-panel-heading"><div><span>PLAN AHEAD</span><h2>Upcoming assignments</h2><p>Published assignments with upcoming due dates.</p></div><span className="teacher-assessment-heading-icon"><FileText size={18} /></span></header>
        {loading ? <div className="teacher-dashboard-skeleton" aria-label="Loading assignments"><i /><i /><i /></div> : !hasSnapshot ? <div className="teacher-dashboard-empty teacher-assessment-empty"><span><FileText size={19} /></span><strong>Assignment list unavailable</strong><p>We couldn’t load the current list. Try again when your connection is stable.</p></div> : upcomingAssignments.length ? <div className="teacher-assessment-list">{upcomingAssignments.map(item => { const releasePending = new Date(item.assigned_at).getTime() > Date.now(); return <Link to={`/classes/${item.class_id}?tab=classwork&focus=assignment-published&assignment=${item.id}`} className="teacher-assessment-item" key={item.id}><span className={`teacher-assessment-type assignment ${releasePending ? 'scheduled' : ''}`}>{releasePending ? 'SCHEDULED' : 'WORK'}</span><span className="teacher-assessment-copy"><strong>{item.title}</strong><small>{classNames.get(item.class_id) ?? 'Class'}</small></span><span className="teacher-assessment-close"><Clock3 size={13} /> {releasePending ? `Opens ${new Date(item.assigned_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ` : ''}Due {new Date(item.due_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span><ArrowRight className="teacher-class-arrow" size={15} /></Link> })}</div> : <div className="teacher-dashboard-empty teacher-assessment-empty"><span><FileText size={19} /></span><strong>No upcoming assignments</strong><p>Published assignment deadlines will appear here.</p></div>}
        <Link to="/calendar" className="teacher-dashboard-more">View teaching calendar <ArrowRight size={14} /></Link>
      </section>
    </div>
  </div>
}
