import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Award, BookOpenCheck, ClipboardCheck, RefreshCw, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

type GradeRecord = {
  class_id: string
  class_name: string
  class_section: string | null
  grading_period_id: string | null
  grading_period_name: string | null
  grading_period_sequence: number | null
  overall_percentage: number
  grade_label: string
  is_passing: boolean
  published_at: string
}
type ReturnedSubmission = { id: string; assignment_id: string; score: number | null; returned_at: string }
type AssignmentSummary = { id: string; class_id: string; title: string; max_points: number }
type ClassSummary = { id: string; name: string; section: string | null }
type ReturnedWork = { id: string; assignment_id: string; class_id: string; class_name: string; title: string; score: number | null; max_points: number; returned_at: string }

export function StudentAcademicSnapshot({ userId }: { userId: string }) {
  const [records, setRecords] = useState<GradeRecord[]>([])
  const [hasGradeSnapshot, setHasGradeSnapshot] = useState(false)
  const [returnedWork, setReturnedWork] = useState<ReturnedWork[]>([])
  const [hasReturnedSnapshot, setHasReturnedSnapshot] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [returnedError, setReturnedError] = useState('')
  const [retryVersion, setRetryVersion] = useState(0)

  useEffect(() => {
    const client = supabase
    if (!client) { setLoading(false); setError('The school workspace is not connected.'); return }
    let active = true
    let retryTimer: number | undefined
    let retryAttempt = 0
    let refreshing = false
    let queuedRefresh = false
    const load = async () => {
      let failed = false
      setError('')
      setReturnedError('')
      const [gradeResult, submissionResult] = await Promise.all([
        client.rpc('get_student_academic_records'),
        client.from('assignment_submissions').select('id,assignment_id,score,returned_at').eq('student_id', userId).eq('status', 'returned').not('returned_at', 'is', null).order('returned_at', { ascending: false }).limit(5),
      ])
      if (!active) return
      if (gradeResult.error) { failed = true; setError(gradeResult.error.message) }
      else {
        setRecords(((gradeResult.data ?? []) as GradeRecord[]).filter(record => !record.grading_period_id))
        setHasGradeSnapshot(true)
      }
      if (submissionResult.error) {
        failed = true
        setReturnedError(submissionResult.error.message)
      } else {
        const submissions = (submissionResult.data ?? []) as ReturnedSubmission[]
        if (!submissions.length) { setReturnedWork([]); setHasReturnedSnapshot(true) }
        else {
          const assignmentIds = [...new Set(submissions.map(row => row.assignment_id))]
          const { data: assignmentData, error: assignmentError } = await client.from('assignments').select('id,class_id,title,max_points').in('id', assignmentIds)
          if (!active) return
          if (assignmentError) {
            failed = true
            setReturnedError(assignmentError.message)
          } else {
            const assignments = (assignmentData ?? []) as AssignmentSummary[]
            const classIds = [...new Set(assignments.map(row => row.class_id))]
            const { data: classData, error: classError } = classIds.length
              ? await client.from('classes').select('id,name,section').in('id', classIds)
              : { data: [], error: null }
            if (!active) return
            if (classError) {
              failed = true
              setReturnedError(classError.message)
            } else {
              const assignmentById = new Map(assignments.map(row => [row.id, row]))
              const classById = new Map(((classData ?? []) as ClassSummary[]).map(row => [row.id, `${row.name}${row.section ? ` · ${row.section}` : ''}`]))
              setReturnedWork(submissions.flatMap(submission => {
                const assignment = assignmentById.get(submission.assignment_id)
                return assignment ? [{ id: submission.id, assignment_id: assignment.id, class_id: assignment.class_id, class_name: classById.get(assignment.class_id) ?? 'Class', title: assignment.title, score: submission.score, max_points: assignment.max_points, returned_at: submission.returned_at }] : []
              }))
              setHasReturnedSnapshot(true)
            }
          }
        }
      }
      if (failed) {
        window.clearTimeout(retryTimer)
        retryTimer = window.setTimeout(refresh, Math.min(30_000, 2_000 * (2 ** retryAttempt++)))
      } else {
        retryAttempt = 0
        window.clearTimeout(retryTimer)
      }
      setLoading(false)
    }
    const refresh = () => {
      if (refreshing) { queuedRefresh = true; return }
      refreshing = true
      void load().catch(loadError => {
        if (active) {
          const message = loadError instanceof Error ? loadError.message : 'Could not load grade updates.'
          setError(message)
          setReturnedError(message)
          setLoading(false)
          window.clearTimeout(retryTimer)
          retryTimer = window.setTimeout(refresh, Math.min(30_000, 2_000 * (2 ** retryAttempt++)))
        }
      }).finally(() => {
        refreshing = false
        if (queuedRefresh && active) { queuedRefresh = false; refresh() }
      })
    }
    const channel = client.channel(`student-returned-grades-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${userId}` }, payload => {
        const eventKey = (payload.new as { event_key?: string }).event_key ?? ''
        if (eventKey.startsWith('assignment-return:') || eventKey.startsWith('grade:')) refresh()
      })
      .subscribe()
    window.addEventListener('focus', refresh)
    refresh()
    return () => { active = false; window.clearTimeout(retryTimer); window.removeEventListener('focus', refresh); void client.removeChannel(channel) }
  }, [userId, retryVersion])

  const latestByClass = useMemo(() => {
    const grouped = new Map<string, GradeRecord[]>()
    for (const record of records) grouped.set(record.class_id, [...(grouped.get(record.class_id) ?? []), record])
    return [...grouped.values()].map(group => {
      return group.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())[0]
    }).sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())
  }, [records])

  const average = latestByClass.length
    ? latestByClass.reduce((sum, record) => sum + Number(record.overall_percentage), 0) / latestByClass.length
    : null
  const passing = latestByClass.filter(record => record.is_passing).length
  const latestDate = latestByClass[0]?.published_at

  return <section className="student-academic-snapshot">
    <header className="student-snapshot-heading"><div><span className="section-kicker">ACADEMIC PROGRESS</span><h2>Your grade snapshot</h2><p>Latest published overall result for each class.</p></div><Link to="/reports" className="student-snapshot-link">Full records <ArrowRight size={15} /></Link></header>
    {error && hasGradeSnapshot && <div className="student-snapshot-message student-snapshot-error" role="status"><span>Couldn’t refresh your grade summary. Showing your last loaded results.</span><button type="button" onClick={() => setRetryVersion(version => version + 1)}><RefreshCw size={13} /> Retry</button></div>}
    {loading && !hasGradeSnapshot ? <div className="student-snapshot-loading"><span className="loading-mark" />Loading your grades…</div>
      : !hasGradeSnapshot && error ? <div className="student-snapshot-message student-snapshot-error"><span>Couldn’t load your grade summary. {error.includes('get_student_academic_records') ? 'Apply SQL step 24 to enable academic records.' : 'Please try again later.'}</span><button type="button" onClick={() => setRetryVersion(version => version + 1)}><RefreshCw size={13} /> Retry</button></div>
        : latestByClass.length === 0 ? <div className="student-snapshot-message"><span className="student-snapshot-empty-icon"><BookOpenCheck size={19} /></span><div><strong>No published grades yet</strong><p>Your class results will appear here after your teacher publishes them.</p></div><Link to="/classes">View classes <ArrowRight size={14} /></Link></div>
          : <>
            <div className="student-snapshot-stats"><article><span><TrendingUp size={14} /> CLASS AVERAGE</span><strong>{average?.toFixed(1)}%</strong><small>Across {latestByClass.length} {latestByClass.length === 1 ? 'class' : 'classes'}</small></article><article><span><Award size={14} /> PASSING RESULTS</span><strong>{passing}<small> / {latestByClass.length}</small></strong><small>Latest published class grades</small></article><article><span><BookOpenCheck size={14} /> MOST RECENT</span><strong className="student-snapshot-date">{latestDate ? new Date(latestDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—'}</strong><small>{latestDate ? new Date(latestDate).toLocaleDateString(undefined, { year: 'numeric' }) : 'No publication date'}</small></article></div>
            <div className="student-snapshot-class-list">{latestByClass.slice(0, 4).map(record => <Link to={`/classes/${record.class_id}`} className="student-snapshot-class" key={record.class_id}>
              <span className="student-snapshot-class-icon"><BookOpenCheck size={16} /></span><span className="student-snapshot-class-name"><strong>{record.class_name}{record.class_section ? ` · ${record.class_section}` : ''}</strong><small>Published class grade · {record.grade_label}</small></span>
              <span className={`student-snapshot-grade ${record.is_passing ? 'passing' : 'not-passing'}`}>{Number(record.overall_percentage).toFixed(1)}%</span><ArrowRight className="student-snapshot-arrow" size={15} />
            </Link>)}</div>
            {latestByClass.length > 4 && <Link to="/reports" className="student-snapshot-more">See all {latestByClass.length} class results <ArrowRight size={14} /></Link>}
          </>}
    {!loading && returnedError && <div className="student-snapshot-message student-snapshot-error" role={hasReturnedSnapshot ? 'status' : 'alert'}><span>{hasReturnedSnapshot ? 'Couldn’t refresh returned assignment grades. Showing the last loaded results.' : 'Couldn’t load returned assignment grades. Please try again later.'}</span><button type="button" onClick={() => setRetryVersion(version => version + 1)}><RefreshCw size={13} /> Retry</button></div>}
    {!loading && returnedWork.length > 0 && <div className="student-returned-work"><header><div><span className="section-kicker">ASSIGNMENT FEEDBACK</span><h3>Recently returned</h3></div><span>{returnedWork.length} {returnedWork.length === 1 ? 'result' : 'results'}</span></header><div className="student-returned-work-list">{returnedWork.map(work => <Link key={work.id} to={`/classes/${work.class_id}?tab=classwork&focus=assignment-return&submission=${encodeURIComponent(work.id)}`} className="student-returned-work-row"><span className="student-returned-work-icon"><ClipboardCheck size={16} /></span><span className="student-returned-work-copy"><strong>{work.title}</strong><small>{work.class_name} · Returned {new Date(work.returned_at).toLocaleDateString()}</small></span><span className="student-returned-work-score">{work.score ?? '—'}<small> / {work.max_points}</small></span><ArrowRight className="student-snapshot-arrow" size={15} /></Link>)}</div></div>}
  </section>
}
