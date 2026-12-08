import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardList, Clock3, GraduationCap, Plus, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

type ClassItem = { id: string; name: string; section: string | null; grade_level: string | null; room: string | null; is_active: boolean }
type UpcomingAssessment = { id: string; class_id: string; title: string; activity_type: 'quiz' | 'exam'; opens_at: string; closes_at: string }

export function TeacherDashboard({ userId, name }: { userId: string; name: string }) {
  const [classes, setClasses] = useState<ClassItem[]>([])
  const [upcoming, setUpcoming] = useState<UpcomingAssessment[]>([])
  const [studentCount, setStudentCount] = useState<number | null>(null)
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const greeting = useMemo(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  }, [])
  const today = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())

  useEffect(() => {
    if (!supabase) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    const client = supabase
    let active = true
    const load = async () => {
      setLoading(true)
      setError('')
      const { data, error: classError } = await client.from('classes')
        .select('id,name,section,grade_level,room,is_active').eq('teacher_id', userId).order('name')
      if (!active) return
      if (classError) {
        setError(classError.message)
        setClasses([]); setUpcoming([]); setStudentCount(0); setPendingCount(0); setLoading(false)
        return
      }
      const classRows = (data ?? []) as ClassItem[]
      setClasses(classRows)
      const classIds = classRows.map(item => item.id)
      if (!classIds.length) {
        setUpcoming([]); setStudentCount(0); setPendingCount(0); setLoading(false)
        return
      }
      const now = new Date().toISOString()
      const [enrolled, pending, assessments] = await Promise.all([
        client.from('class_enrollments').select('id', { count: 'exact', head: true }).in('class_id', classIds).eq('status', 'enrolled'),
        client.from('class_enrollments').select('id', { count: 'exact', head: true }).in('class_id', classIds).eq('status', 'pending'),
        client.from('quizzes').select('id,class_id,title,activity_type,opens_at,closes_at').in('class_id', classIds)
          .not('published_at', 'is', null).gt('closes_at', now).order('opens_at').limit(5),
      ])
      if (!active) return
      const failure = enrolled.error || pending.error || assessments.error
      if (failure) setError(failure.message)
      setStudentCount(enrolled.count ?? 0)
      setPendingCount(pending.count ?? 0)
      setUpcoming((assessments.data ?? []) as UpcomingAssessment[])
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [userId])

  const classNames = new Map(classes.map(item => [item.id, item.name]))
  const activeClasses = classes.filter(item => item.is_active)
  const openAssessments = upcoming.filter(item => new Date(item.opens_at).getTime() <= Date.now()).length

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

    {error && <div className="inline-error" role="alert">Could not load all teacher dashboard data: {error}</div>}

    <section className="teacher-dashboard-stats" aria-label="Teaching overview">
      <article className="teacher-dashboard-stat"><span className="teacher-stat-icon maroon"><BookOpen size={17} /></span><div><small>ACTIVE CLASSES</small><strong>{loading ? '—' : activeClasses.length}</strong><span>{classes.length === 1 ? 'class assigned' : 'classes assigned'}</span></div><Link to="/classes" aria-label="View classes"><ArrowUpRight size={16} /></Link></article>
      <article className="teacher-dashboard-stat"><span className="teacher-stat-icon gold"><UsersRound size={17} /></span><div><small>ENROLLED STUDENTS</small><strong>{loading ? '—' : studentCount}</strong><span>Across your classes</span></div><Link to="/classes" aria-label="View class rosters"><ArrowUpRight size={16} /></Link></article>
      <article className={`teacher-dashboard-stat ${pendingCount ? 'teacher-stat-attention' : ''}`}><span className="teacher-stat-icon rose"><ClipboardList size={17} /></span><div><small>JOIN REQUESTS</small><strong>{loading ? '—' : pendingCount}</strong><span>{pendingCount ? 'Waiting for your review' : 'All caught up'}</span></div><Link to="/classes" aria-label="Review class requests"><ArrowUpRight size={16} /></Link></article>
      <article className="teacher-dashboard-stat"><span className="teacher-stat-icon green"><Activity size={17} /></span><div><small>OPEN ASSESSMENTS</small><strong>{loading ? '—' : openAssessments}</strong><span>{upcoming.length} upcoming in total</span></div><Link to="/classes" aria-label="Open classes and assessments"><ArrowUpRight size={16} /></Link></article>
    </section>

    <div className="teacher-dashboard-content">
      <section className="teacher-dashboard-panel teacher-classes-panel">
        <header className="teacher-dashboard-panel-heading"><div><span>YOUR TEACHING</span><h2>My classes</h2><p>Open a class to manage lessons and student work.</p></div><Link to="/classes" className="teacher-panel-link">All classes <ArrowRight size={14} /></Link></header>
        {loading ? <div className="teacher-dashboard-skeleton" aria-label="Loading classes"><i /><i /><i /></div> : classes.length ? <div className="teacher-dashboard-class-list">{classes.slice(0, 4).map(item => <Link to={`/classes/${item.id}`} className="teacher-dashboard-class" key={item.id}><span className="teacher-class-icon"><BookOpen size={17} /></span><span className="teacher-class-copy"><strong>{item.name}</strong><small>{[item.grade_level, item.section && `Section ${item.section}`, item.room && `Room ${item.room}`].filter(Boolean).join(' · ') || 'Class workspace'}</small></span><span className={`teacher-class-status ${item.is_active ? 'is-active' : ''}`}>{item.is_active ? 'Active' : 'Inactive'}</span><ArrowRight className="teacher-class-arrow" size={16} /></Link>)}</div> : <div className="teacher-dashboard-empty"><span><BookOpen size={19} /></span><strong>Set up your teaching space</strong><p>Add a subject, then create a class and share its enrollment code with your students.</p><div className="teacher-dashboard-empty-actions"><Link to="/subjects">Add a subject <ArrowRight size={14} /></Link><Link to="/classes">Create a class <ArrowRight size={14} /></Link></div></div>}
        {classes.length > 4 && <Link to="/classes" className="teacher-dashboard-more">View {classes.length - 4} more classes <ArrowRight size={14} /></Link>}
      </section>

      <section className="teacher-dashboard-panel teacher-assessments-panel">
        <header className="teacher-dashboard-panel-heading"><div><span>PLAN AHEAD</span><h2>Upcoming assessments</h2><p>Published quizzes and exams in your classes.</p></div><span className="teacher-assessment-heading-icon"><ChartNoAxesCombined size={18} /></span></header>
        {loading ? <div className="teacher-dashboard-skeleton" aria-label="Loading assessments"><i /><i /><i /></div> : upcoming.length ? <div className="teacher-assessment-list">{upcoming.slice(0, 4).map(item => <Link to={`/classes/${item.class_id}`} className="teacher-assessment-item" key={item.id}><span className={`teacher-assessment-type ${item.activity_type}`}>{item.activity_type === 'exam' ? 'EXAM' : 'QUIZ'}</span><span className="teacher-assessment-copy"><strong>{item.title}</strong><small>{classNames.get(item.class_id) ?? 'Class'} · {new Date(item.opens_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small></span><span className="teacher-assessment-close"><Clock3 size={13} /> Closes {new Date(item.closes_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span><ArrowRight className="teacher-class-arrow" size={15} /></Link>)}</div> : <div className="teacher-dashboard-empty teacher-assessment-empty"><span><CalendarDays size={19} /></span><strong>No upcoming assessments</strong><p>Published quizzes and exams will appear here as their dates approach.</p></div>}
        <Link to="/calendar" className="teacher-dashboard-more">View teaching calendar <ArrowRight size={14} /></Link>
      </section>
    </div>
  </div>
}
