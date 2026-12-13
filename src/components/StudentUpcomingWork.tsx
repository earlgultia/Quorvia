import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpenCheck, CalendarClock, ClipboardCheck, FileText, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

type ClassRow = { id: string; name: string; section: string | null }
type UpcomingItem = { id: string; targetId: string; classId: string; className: string; title: string; type: 'assignment' | 'quiz' | 'exam'; action: string; at: string }

const dateLabel = (value: string) => {
  const date = new Date(value)
  const today = new Date()
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  if (date.toDateString() === today.toDateString()) return `Today · ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
  if (date.toDateString() === tomorrow.toDateString()) return `Tomorrow · ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

export function StudentUpcomingWork({ userId }: { userId: string }) {
  const [items, setItems] = useState<UpcomingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [hasSnapshot, setHasSnapshot] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const retryRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    let transitionTimer: number | undefined
    let retryTimer: number | undefined
    let retryAttempt = 0
    let refreshing = false
    let refreshQueued = false

    const load = async () => {
      window.clearTimeout(transitionTimer)
      const now = new Date()
      const horizon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
      const { data: classRows, error: classError } = await client.from('classes').select('id,name,section').order('name')
      if (classError) throw classError
      const classes = (classRows ?? []) as ClassRow[]
      if (!classes.length) {
        if (active) {
          setItems([]); setHasSnapshot(true); setError(''); setLoading(false)
          retryAttempt = 0
          window.clearTimeout(retryTimer)
        }
        return
      }
      const classNames = new Map(classes.map(item => [item.id, `${item.name}${item.section ? ` · ${item.section}` : ''}`]))
      const classIds = classes.map(item => item.id)
      const [assignments, assessments] = await Promise.all([
        client.from('assignments').select('id,class_id,title,assigned_at,due_at')
          .in('class_id', classIds).gte('due_at', now.toISOString()).lte('due_at', horizon.toISOString())
          .is('archived_at', null).order('due_at').limit(20),
        client.from('quizzes').select('id,class_id,title,activity_type,opens_at,closes_at,attempts_allowed')
          .in('class_id', classIds).lte('opens_at', horizon.toISOString()).gte('closes_at', now.toISOString())
          .is('archived_at', null).order('closes_at').limit(20),
      ])
      if (assignments.error) throw assignments.error
      if (assessments.error) throw assessments.error
      if (!active) return

      const assignmentIds = (assignments.data ?? []).map(item => item.id)
      const quizIds = (assessments.data ?? []).map(item => item.id)
      const [studentSubmissions, studentAttempts] = await Promise.all([
        assignmentIds.length
          ? client.from('assignment_submissions').select('assignment_id').eq('student_id', userId).in('assignment_id', assignmentIds)
          : Promise.resolve({ data: [], error: null }),
        quizIds.length
          ? client.from('quiz_attempts').select('quiz_id,status,ends_at').eq('student_id', userId).in('quiz_id', quizIds)
          : Promise.resolve({ data: [], error: null }),
      ])
      if (studentSubmissions.error) throw studentSubmissions.error
      if (studentAttempts.error) throw studentAttempts.error
      const submittedAssignmentIds = new Set((studentSubmissions.data ?? []).map(row => row.assignment_id))
      const attemptsByQuiz = new Map<string, { status: string; ends_at: string }[]>()
      for (const attempt of studentAttempts.data ?? []) {
        const quizAttempts = attemptsByQuiz.get(attempt.quiz_id) ?? []
        quizAttempts.push(attempt)
        attemptsByQuiz.set(attempt.quiz_id, quizAttempts)
      }

      const next: UpcomingItem[] = (assignments.data ?? []).filter(item => !submittedAssignmentIds.has(item.id)).map(item => {
        const opensAt = new Date(item.assigned_at)
        const opensLater = opensAt.getTime() > now.getTime()
        return {
          id: `assignment-${item.id}`, targetId: item.id, classId: item.class_id, className: classNames.get(item.class_id) ?? 'Class', title: item.title,
          type: 'assignment', action: opensLater ? 'Opens' : 'Due', at: opensLater ? opensAt.toISOString() : item.due_at,
        }
      })
      for (const assessment of assessments.data ?? []) {
        const attempts = attemptsByQuiz.get(assessment.id) ?? []
        const hasLiveAttempt = attempts.some(attempt => attempt.status === 'in_progress' && new Date(attempt.ends_at).getTime() > now.getTime())
        if (!hasLiveAttempt && attempts.length >= assessment.attempts_allowed) continue
        const type = assessment.activity_type as 'quiz' | 'exam'
        const opening = new Date(assessment.opens_at)
        const closing = new Date(assessment.closes_at)
        next.push({ id: `${type}-${assessment.id}`, targetId: assessment.id, classId: assessment.class_id, className: classNames.get(assessment.class_id) ?? 'Class', title: assessment.title, type, action: hasLiveAttempt ? 'In progress' : opening > now ? 'Opens' : 'Closes', at: (opening > now ? opening : closing).toISOString() })
      }
      setItems(next.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 5))
      setHasSnapshot(true)
      setError('')
      setLoading(false)
      retryAttempt = 0
      window.clearTimeout(retryTimer)
      const transitionTimes = [
        ...(assignments.data ?? []).flatMap(item => [new Date(item.assigned_at).getTime(), new Date(item.due_at).getTime()]),
        ...(assessments.data ?? []).flatMap(item => [new Date(item.opens_at).getTime(), new Date(item.closes_at).getTime()]),
      ].filter(timestamp => timestamp > now.getTime())
      const nextTransition = Math.min(...transitionTimes)
      if (Number.isFinite(nextTransition)) {
        window.clearTimeout(transitionTimer)
        transitionTimer = window.setTimeout(refresh, Math.min(2_147_000_000, Math.max(250, nextTransition - now.getTime() + 500)))
      }
    }

    const refresh = () => {
      if (refreshing) { refreshQueued = true; return }
      refreshing = true
      if (active && hasSnapshot) setRefreshing(true)
      void load().catch(loadError => {
        if (!active) return
        setError(loadError instanceof Error ? loadError.message : 'Could not load upcoming classwork.')
        setLoading(false)
        window.clearTimeout(retryTimer)
        const retryDelay = Math.min(30_000, 2_000 * (2 ** retryAttempt++))
        retryTimer = window.setTimeout(refresh, retryDelay)
      }).finally(() => {
        refreshing = false
        if (active) setRefreshing(false)
        if (refreshQueued && active) { refreshQueued = false; refresh() }
      })
    }
    retryRef.current = refresh
    const channel = client.channel(`student-upcoming-work-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${userId}` }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'assignment_submissions', filter: `student_id=eq.${userId}` }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'assignment_submissions', filter: `student_id=eq.${userId}` }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'quiz_attempts', filter: `student_id=eq.${userId}` }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'quiz_attempts', filter: `student_id=eq.${userId}` }, refresh)
      .subscribe()
    window.addEventListener('focus', refresh)
    refresh()
    return () => { active = false; retryRef.current = null; window.clearTimeout(transitionTimer); window.clearTimeout(retryTimer); window.removeEventListener('focus', refresh); void client.removeChannel(channel) }
  }, [userId])

  return <section className="student-upcoming-panel"><header className="student-upcoming-heading"><div><span className="section-kicker">NEXT 30 DAYS</span><h2>Coming up</h2><p>Release dates, deadlines, and assessment windows from your classes.</p></div><span className="student-upcoming-mark"><CalendarClock size={19} /></span></header>
    {error && <button className="student-upcoming-retry" type="button" onClick={() => retryRef.current?.()} disabled={!retryRef.current || refreshing}><RefreshCw size={14} /> Try again</button>}
    {error && !hasSnapshot ? <div className="student-upcoming-empty" role="alert">Could not load your upcoming work. Check your connection and try again.</div> : loading && !hasSnapshot ? <div className="student-upcoming-empty"><span className="loading-mark" /><span>Checking your class schedule…</span></div> : items.length ? <><div className="student-upcoming-list">{items.map(item => {
      const Icon = item.type === 'assignment' ? FileText : item.type === 'exam' ? ClipboardCheck : BookOpenCheck
      const focus = item.type === 'assignment' ? `focus=assignment-published&assignment=${item.targetId}` : `focus=assessment-published&quiz=${item.targetId}`
      return <Link to={`/classes/${item.classId}?tab=classwork&${focus}`} className={`student-upcoming-item is-${item.type}`} key={item.id}><span className="student-upcoming-icon"><Icon size={16} /></span><span className="student-upcoming-copy"><strong>{item.title}</strong><small>{item.className}</small></span><span className="student-upcoming-date"><b>{item.action}</b><small>{dateLabel(item.at)}</small></span></Link>
    })}</div>{error && <div className="student-upcoming-empty" role="status">Couldn’t refresh your schedule. Showing the last loaded information.</div>}</> : <><div className="student-upcoming-empty"><span>No published deadlines or assessments in the next 30 days.</span></div>{error && <div className="student-upcoming-empty" role="status">Couldn’t refresh your schedule. Showing the last loaded information.</div>}</>}
    <Link to="/calendar" className="student-upcoming-calendar">Open calendar <ArrowRight size={14} /></Link>
  </section>
}
