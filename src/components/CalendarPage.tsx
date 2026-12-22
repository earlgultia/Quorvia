import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, Clock3, FileText, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

type ClassRow = { id: string; name: string; section: string | null }
type AssignmentRow = { id: string; class_id: string; title: string; assigned_at: string; due_at: string; published_at: string | null; allow_resubmission: boolean }
type QuizRow = { id: string; class_id: string; title: string; activity_type: 'quiz' | 'exam'; opens_at: string; closes_at: string; published_at: string | null; attempts_allowed: number }
type CalendarEvent = { id: string; targetId: string; classId: string; className: string; title: string; kind: 'assignment' | 'quiz' | 'exam'; label: string; at: string; draft: boolean }

const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const monthLabel = (date: Date) => new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(date)

export function CalendarPage({ userId, role }: { userId: string; role: 'teacher' | 'student' }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryToken, setRetryToken] = useState(0)
  const [selectedDay, setSelectedDay] = useState(() => dateKey(new Date()))
  const [classFilter, setClassFilter] = useState('all')

  useEffect(() => {
    const client = supabase
    if (!client) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    const start = new Date(month.getFullYear(), month.getMonth(), 1)
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 0, 23, 59, 59, 999)
    setLoading(true)
    setError('')
    // Do not leave the previous month's event dots visible while this month loads.
    // If the request fails, stale deadlines could otherwise look like this month's schedule.
    setEvents([])
    let refreshing = false
    let refreshQueued = false
    let classIdsForRealtime = new Set<string>()
    let assignmentIdsForRealtime = new Set<string>()
    let quizIdsForRealtime = new Set<string>()

    const load = async () => {
      const { data: classRows, error: classError } = await client.from('classes').select('id,name,section').order('name')
      if (classError) throw classError
      const visibleClasses = (classRows ?? []) as ClassRow[]
      if (!active) return
      setClasses(visibleClasses)
      classIdsForRealtime = new Set(visibleClasses.map(item => item.id))
      if (!visibleClasses.length) { assignmentIdsForRealtime = new Set(); quizIdsForRealtime = new Set(); setEvents([]); setError(''); setLoading(false); return }

      const classIds = visibleClasses.map(item => item.id)
      const [assignmentResult, quizResult] = await Promise.all([
        client.from('assignments').select('id,class_id,title,assigned_at,due_at,published_at,allow_resubmission')
          .in('class_id', classIds).lte('assigned_at', end.toISOString()).gte('due_at', start.toISOString())
          .is('archived_at', null).order('due_at'),
        client.from('quizzes').select('id,class_id,title,activity_type,opens_at,closes_at,published_at,attempts_allowed')
          .in('class_id', classIds).lte('opens_at', end.toISOString()).gte('closes_at', start.toISOString())
          .is('archived_at', null).order('opens_at'),
      ])
      if (assignmentResult.error) throw assignmentResult.error
      if (quizResult.error) throw quizResult.error
      if (!active) return

      const assignmentIds = (assignmentResult.data ?? []).map(item => item.id)
      const quizIds = (quizResult.data ?? []).map(item => item.id)
      assignmentIdsForRealtime = new Set(assignmentIds)
      quizIdsForRealtime = new Set(quizIds)
      const [submissionResult, attemptResult] = role === 'student' ? await Promise.all([
        assignmentIds.length
          ? client.from('assignment_submissions').select('assignment_id').eq('student_id', userId).in('assignment_id', assignmentIds)
          : Promise.resolve({ data: [], error: null }),
        quizIds.length
          ? client.from('quiz_attempts').select('quiz_id,status,ends_at').eq('student_id', userId).in('quiz_id', quizIds)
          : Promise.resolve({ data: [], error: null }),
      ]) : [{ data: [], error: null }, { data: [], error: null }]
      if (submissionResult.error) throw submissionResult.error
      if (attemptResult.error) throw attemptResult.error
      const submittedIds = new Set((submissionResult.data ?? []).map(row => row.assignment_id))
      const attemptsByQuiz = new Map<string, { status: string; ends_at: string }[]>()
      for (const attempt of attemptResult.data ?? []) {
        const list = attemptsByQuiz.get(attempt.quiz_id) ?? []
        list.push(attempt)
        attemptsByQuiz.set(attempt.quiz_id, list)
      }

      const classNames = new Map(visibleClasses.map(item => [item.id, `${item.name}${item.section ? ` · ${item.section}` : ''}`]))
      const nextEvents: CalendarEvent[] = []
      for (const assignment of (assignmentResult.data ?? []) as AssignmentRow[]) {
        if (role === 'student' && submittedIds.has(assignment.id) && !assignment.allow_resubmission) continue
        const className = classNames.get(assignment.class_id) ?? 'Class'
        const availableAt = new Date(assignment.assigned_at)
        const dueAt = new Date(assignment.due_at)
        const isDraft = role === 'teacher' && !assignment.published_at
        if (availableAt >= start && availableAt <= end) nextEvents.push({ id: `assignment-open-${assignment.id}`, targetId: assignment.id, classId: assignment.class_id, className, title: assignment.title, kind: 'assignment', label: 'Opens', at: assignment.assigned_at, draft: isDraft })
        if (dueAt >= start && dueAt <= end) nextEvents.push({ id: `assignment-due-${assignment.id}`, targetId: assignment.id, classId: assignment.class_id, className, title: assignment.title, kind: 'assignment', label: 'Due', at: assignment.due_at, draft: isDraft })
      }
      for (const quiz of (quizResult.data ?? []) as QuizRow[]) {
        const attempts = attemptsByQuiz.get(quiz.id) ?? []
        const hasLiveAttempt = attempts.some(attempt => attempt.status === 'in_progress' && new Date(attempt.ends_at).getTime() > Date.now())
        if (role === 'student' && !hasLiveAttempt && attempts.length >= quiz.attempts_allowed) continue
        const kind = quiz.activity_type
        const className = classNames.get(quiz.class_id) ?? 'Class'
        if (new Date(quiz.opens_at) >= start && new Date(quiz.opens_at) <= end) nextEvents.push({ id: `open-${quiz.id}`, targetId: quiz.id, classId: quiz.class_id, className, title: quiz.title, kind, label: hasLiveAttempt ? 'In progress' : 'Opens', at: quiz.opens_at, draft: role === 'teacher' && !quiz.published_at })
        if (new Date(quiz.closes_at) >= start && new Date(quiz.closes_at) <= end) nextEvents.push({ id: `close-${quiz.id}`, targetId: quiz.id, classId: quiz.class_id, className, title: quiz.title, kind, label: hasLiveAttempt ? 'In progress' : 'Closes', at: quiz.closes_at, draft: role === 'teacher' && !quiz.published_at })
      }
      setEvents(nextEvents.sort((a, b) => a.at.localeCompare(b.at)))
      setError('')
      setLoading(false)
    }

    const refresh = () => {
      if (refreshing) { refreshQueued = true; return }
      refreshing = true
      void load().catch(loadError => {
        if (!active) return
        setError(loadError instanceof Error ? loadError.message : 'Could not load the class calendar.')
        setLoading(false)
      }).finally(() => {
        refreshing = false
        if (refreshQueued && active) { refreshQueued = false; refresh() }
      })
    }
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') refresh() }
    const calendarChannel = client.channel(`calendar-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'classes', ...(role === 'teacher' ? { filter: `teacher_id=eq.${userId}` } : {}) }, payload => {
        const classId = ((payload.new as { id?: string }).id ?? (payload.old as { id?: string }).id)
        if (classId && (role === 'teacher' || classIdsForRealtime.has(classId))) refresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments' }, payload => {
        const classId = ((payload.new as { class_id?: string }).class_id ?? (payload.old as { class_id?: string }).class_id)
        if (classId && classIdsForRealtime.has(classId)) refresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quizzes' }, payload => {
        const classId = ((payload.new as { class_id?: string }).class_id ?? (payload.old as { class_id?: string }).class_id)
        if (classId && classIdsForRealtime.has(classId)) refresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_enrollments' }, payload => {
        const changed = (payload.new ?? payload.old) as { class_id?: string; student_id?: string }
        if ((changed.class_id && classIdsForRealtime.has(changed.class_id)) || (role === 'student' && changed.student_id === userId)) refresh()
      })
    if (role === 'student') {
      calendarChannel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'assignment_submissions', filter: `student_id=eq.${userId}` }, payload => {
          const assignmentId = ((payload.new as { assignment_id?: string }).assignment_id ?? (payload.old as { assignment_id?: string }).assignment_id)
          if (assignmentId && assignmentIdsForRealtime.has(assignmentId)) refresh()
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_attempts', filter: `student_id=eq.${userId}` }, payload => {
          const quizId = ((payload.new as { quiz_id?: string }).quiz_id ?? (payload.old as { quiz_id?: string }).quiz_id)
          if (quizId && quizIdsForRealtime.has(quizId)) refresh()
        })
    }
    const channel = calendarChannel.subscribe(status => { if (status === 'SUBSCRIBED') refresh() })
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    refresh()
    return () => { active = false; window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refreshWhenVisible); void client.removeChannel(channel) }
  }, [month, retryToken, role, userId])

  useEffect(() => {
    if (classFilter !== 'all' && !classes.some(item => item.id === classFilter)) setClassFilter('all')
  }, [classFilter, classes])

  const calendarDays = useMemo(() => {
    const firstDay = new Date(month.getFullYear(), month.getMonth(), 1)
    const start = new Date(firstDay.getFullYear(), firstDay.getMonth(), 1 - firstDay.getDay())
    return Array.from({ length: 42 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index))
  }, [month])
  const filteredEvents = useMemo(() => classFilter === 'all' ? events : events.filter(event => event.classId === classFilter), [events, classFilter])
  const eventsByDay = useMemo(() => {
    const grouped = new Map<string, CalendarEvent[]>()
    for (const event of filteredEvents) grouped.set(dateKey(new Date(event.at)), [...(grouped.get(dateKey(new Date(event.at))) ?? []), event])
    return grouped
  }, [filteredEvents])
  const currentEvents = eventsByDay.get(selectedDay) ?? []
  const moveMonth = (step: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + step, 1)
    setMonth(next)
    setSelectedDay(dateKey(next))
  }
  const todayKey = dateKey(new Date())

  return <div className="page-content calendar-page">
    <div className="calendar-page-heading"><div><span className="section-kicker">YOUR CLASS SCHEDULE</span><h1>Calendar</h1><p>Keep assignment deadlines and assessment windows in view.</p></div><span className="calendar-page-mark"><CalendarDays size={21} /></span></div>
    {error && <div className="inline-error calendar-load-error" role="alert"><span>{error}</span><button type="button" className="button button-outline calendar-retry-button" onClick={() => setRetryToken(value => value + 1)}><RefreshCw size={14} />Try again</button></div>}
    <section className="calendar-panel" aria-label="Monthly class calendar">
      <div className="calendar-toolbar"><div><span className="calendar-month-caption">MONTH VIEW</span><h2>{monthLabel(month)}</h2></div><div className="calendar-controls"><button type="button" onClick={() => moveMonth(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button><button type="button" className="calendar-today-button" onClick={() => { const now = new Date(); const first = new Date(now.getFullYear(), now.getMonth(), 1); setMonth(first); setSelectedDay(dateKey(now)) }}>Today</button><button type="button" onClick={() => moveMonth(1)} aria-label="Next month"><ChevronRight size={18} /></button></div></div>
      <label className="calendar-class-filter"><span>Show schedule for</span><select aria-label="Filter calendar by class" value={classFilter} onChange={event => setClassFilter(event.target.value)}><option value="all">All classes</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name}{item.section ? ` · ${item.section}` : ''}</option>)}</select><small>{filteredEvents.length} {filteredEvents.length === 1 ? 'scheduled item' : 'scheduled items'} this month</small></label>
      <div className="calendar-grid calendar-weekdays" aria-hidden="true">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <span key={day}>{day}</span>)}</div>
      <div className="calendar-grid calendar-days">{calendarDays.map(day => {
        const key = dateKey(day)
        const dayEvents = eventsByDay.get(key) ?? []
        const inMonth = day.getMonth() === month.getMonth()
        const accessibleDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(day)
        const accessibleEvents = dayEvents.length
          ? dayEvents.map(event => `${event.label}: ${event.title}`).join('; ')
          : 'No scheduled items'
        return <button type="button" key={key} className={`calendar-day ${inMonth ? '' : 'is-outside'} ${key === selectedDay ? 'is-selected' : ''} ${key === todayKey ? 'is-today' : ''}`} onClick={() => { setSelectedDay(key); if (!inMonth) setMonth(new Date(day.getFullYear(), day.getMonth(), 1)) }} aria-label={`${accessibleDate}. ${accessibleEvents}`} aria-pressed={key === selectedDay}>
          <span className="calendar-day-number">{day.getDate()}</span>
          <span className="calendar-day-events">{dayEvents.slice(0, 2).map(event => <i key={event.id} className={`calendar-dot is-${event.kind}`} title={`${event.label}: ${event.title}`} />)}{dayEvents.length > 2 && <small>+{dayEvents.length - 2}</small>}</span>
        </button>
      })}</div>
      <div className="calendar-legend"><span><i className="is-assignment" /> Assignment due</span><span><i className="is-quiz" /> Quiz window</span><span><i className="is-exam" /> Exam window</span></div>
    </section>
    <section className="calendar-agenda"><div className="calendar-agenda-heading"><div><span className="section-kicker">DAY AGENDA</span><h2>{new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(`${selectedDay}T12:00:00`))}</h2></div><span className="calendar-agenda-count">{currentEvents.length} {currentEvents.length === 1 ? 'item' : 'items'}</span></div>
      {loading ? <div className="calendar-empty"><span className="loading-mark" /><p>Loading your class schedule…</p></div> : currentEvents.length ? <div className="calendar-agenda-list">{currentEvents.map(event => {
        const Icon = event.kind === 'assignment' ? FileText : ClipboardCheck
        const focus = event.kind === 'assignment' ? `focus=assignment-published&assignment=${event.targetId}` : `focus=assessment-published&quiz=${event.targetId}`
        return <Link className={`calendar-agenda-item is-${event.kind}`} to={`/classes/${event.classId}?tab=classwork&${focus}`} key={event.id}><span className="calendar-agenda-icon"><Icon size={17} /></span><span className="calendar-agenda-copy"><strong>{event.title}</strong><small>{event.className}{event.draft ? ' · Draft' : ''}</small></span><span className="calendar-agenda-time"><b>{event.label}</b><small><Clock3 size={12} />{new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(event.at))}</small></span></Link>
      })}</div> : <div className="calendar-empty"><span className="calendar-empty-icon"><CalendarDays size={20} /></span><p>No assignments or assessments scheduled for this day.</p></div>}
    </section>
    {!classes.length && !loading && !error && <div className="calendar-no-classes">Your classes will appear here once you join a class or create one.</div>}
  </div>
}
