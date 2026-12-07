import { useEffect, useState } from 'react'
import { ArrowRight, BookOpenCheck, CalendarClock, ClipboardCheck, FileText } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

type ClassRow = { id: string; name: string; section: string | null }
type UpcomingItem = { id: string; classId: string; className: string; title: string; type: 'assignment' | 'quiz' | 'exam'; action: string; at: string }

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
  const [error, setError] = useState('')

  useEffect(() => {
    const client = supabase
    if (!client) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    const now = new Date()
    const horizon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

    const load = async () => {
      const { data: classRows, error: classError } = await client.from('classes').select('id,name,section').order('name')
      if (classError) throw classError
      const classes = (classRows ?? []) as ClassRow[]
      if (!classes.length) { if (active) { setItems([]); setLoading(false) }; return }
      const classNames = new Map(classes.map(item => [item.id, `${item.name}${item.section ? ` · ${item.section}` : ''}`]))
      const classIds = classes.map(item => item.id)
      const [assignments, assessments] = await Promise.all([
        client.from('assignments').select('id,class_id,title,due_at')
          .in('class_id', classIds).gte('due_at', now.toISOString()).lte('due_at', horizon.toISOString())
          .is('archived_at', null).order('due_at').limit(20),
        client.from('quizzes').select('id,class_id,title,activity_type,opens_at,closes_at')
          .in('class_id', classIds).lte('opens_at', horizon.toISOString()).gte('closes_at', now.toISOString())
          .is('archived_at', null).order('closes_at').limit(20),
      ])
      if (assignments.error) throw assignments.error
      if (assessments.error) throw assessments.error
      if (!active) return

      const next: UpcomingItem[] = (assignments.data ?? []).map(item => ({
        id: `assignment-${item.id}`, classId: item.class_id, className: classNames.get(item.class_id) ?? 'Class', title: item.title,
        type: 'assignment', action: 'Due', at: item.due_at,
      }))
      for (const assessment of assessments.data ?? []) {
        const type = assessment.activity_type as 'quiz' | 'exam'
        const opening = new Date(assessment.opens_at)
        const closing = new Date(assessment.closes_at)
        next.push({ id: `${type}-${assessment.id}`, classId: assessment.class_id, className: classNames.get(assessment.class_id) ?? 'Class', title: assessment.title, type, action: opening > now ? 'Opens' : 'Closes', at: (opening > now ? opening : closing).toISOString() })
      }
      setItems(next.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 5))
      setLoading(false)
    }

    void load().catch(loadError => {
      if (!active) return
      setError(loadError instanceof Error ? loadError.message : 'Could not load upcoming classwork.')
      setItems([])
      setLoading(false)
    })
    return () => { active = false }
  }, [userId])

  return <section className="student-upcoming-panel"><header className="student-upcoming-heading"><div><span className="section-kicker">NEXT 30 DAYS</span><h2>Coming up</h2><p>Deadlines and assessment windows from your classes.</p></div><span className="student-upcoming-mark"><CalendarClock size={19} /></span></header>
    {error ? <div className="student-upcoming-empty" role="alert">Could not load your upcoming work.</div> : loading ? <div className="student-upcoming-empty"><span className="loading-mark" /><span>Checking your class schedule…</span></div> : items.length ? <div className="student-upcoming-list">{items.map(item => {
      const Icon = item.type === 'assignment' ? FileText : item.type === 'exam' ? ClipboardCheck : BookOpenCheck
      return <Link to={`/classes/${item.classId}`} className={`student-upcoming-item is-${item.type}`} key={item.id}><span className="student-upcoming-icon"><Icon size={16} /></span><span className="student-upcoming-copy"><strong>{item.title}</strong><small>{item.className}</small></span><span className="student-upcoming-date"><b>{item.action}</b><small>{dateLabel(item.at)}</small></span></Link>
    })}</div> : <div className="student-upcoming-empty"><span>No published deadlines or assessments in the next 30 days.</span></div>}
    <Link to="/calendar" className="student-upcoming-calendar">Open calendar <ArrowRight size={14} /></Link>
  </section>
}
