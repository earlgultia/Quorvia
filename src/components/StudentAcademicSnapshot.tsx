import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Award, BookOpenCheck, TrendingUp } from 'lucide-react'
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

export function StudentAcademicSnapshot({ userId }: { userId: string }) {
  const [records, setRecords] = useState<GradeRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) { setLoading(false); setError('The school workspace is not connected.'); return }
    let active = true
    supabase.rpc('get_student_academic_records').then(({ data, error: requestError }) => {
      if (!active) return
      if (requestError) setError(requestError.message)
      else setRecords((data ?? []) as GradeRecord[])
      setLoading(false)
    })
    return () => { active = false }
  }, [userId])

  const latestByClass = useMemo(() => {
    const grouped = new Map<string, GradeRecord[]>()
    for (const record of records) grouped.set(record.class_id, [...(grouped.get(record.class_id) ?? []), record])
    return [...grouped.values()].map(group => {
      const overall = group.filter(record => !record.grading_period_id)
      const candidates = overall.length ? overall : group
      return candidates.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
        || (b.grading_period_sequence ?? 0) - (a.grading_period_sequence ?? 0))[0]
    }).sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())
  }, [records])

  const average = latestByClass.length
    ? latestByClass.reduce((sum, record) => sum + Number(record.overall_percentage), 0) / latestByClass.length
    : null
  const passing = latestByClass.filter(record => record.is_passing).length
  const latestDate = latestByClass[0]?.published_at

  return <section className="student-academic-snapshot">
    <header className="student-snapshot-heading"><div><span className="section-kicker">ACADEMIC PROGRESS</span><h2>Your grade snapshot</h2><p>Latest published overall result for each class.</p></div><Link to="/reports" className="student-snapshot-link">Full records <ArrowRight size={15} /></Link></header>
    {error ? <div className="student-snapshot-message student-snapshot-error">Couldn’t load your grade summary. {error.includes('get_student_academic_records') ? 'Apply SQL step 24 to enable academic records.' : 'Please try again later.'}</div>
      : loading ? <div className="student-snapshot-loading"><span className="loading-mark" />Loading your grades…</div>
        : latestByClass.length === 0 ? <div className="student-snapshot-message"><span className="student-snapshot-empty-icon"><BookOpenCheck size={19} /></span><div><strong>No published grades yet</strong><p>Your class results will appear here after your teacher publishes them.</p></div><Link to="/classes">View classes <ArrowRight size={14} /></Link></div>
          : <>
            <div className="student-snapshot-stats"><article><span><TrendingUp size={14} /> CLASS AVERAGE</span><strong>{average?.toFixed(1)}%</strong><small>Across {latestByClass.length} {latestByClass.length === 1 ? 'class' : 'classes'}</small></article><article><span><Award size={14} /> PASSING RESULTS</span><strong>{passing}<small> / {latestByClass.length}</small></strong><small>Latest published class grades</small></article><article><span><BookOpenCheck size={14} /> MOST RECENT</span><strong className="student-snapshot-date">{latestDate ? new Date(latestDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—'}</strong><small>{latestDate ? new Date(latestDate).toLocaleDateString(undefined, { year: 'numeric' }) : 'No publication date'}</small></article></div>
            <div className="student-snapshot-class-list">{latestByClass.slice(0, 4).map(record => <Link to={`/classes/${record.class_id}`} className="student-snapshot-class" key={record.class_id}>
              <span className="student-snapshot-class-icon"><BookOpenCheck size={16} /></span><span className="student-snapshot-class-name"><strong>{record.class_name}{record.class_section ? ` · ${record.class_section}` : ''}</strong><small>{record.grading_period_name ?? 'Overall class grade'} · {record.grade_label}</small></span>
              <span className={`student-snapshot-grade ${record.is_passing ? 'passing' : 'not-passing'}`}>{Number(record.overall_percentage).toFixed(1)}%</span><ArrowRight className="student-snapshot-arrow" size={15} />
            </Link>)}</div>
            {latestByClass.length > 4 && <Link to="/reports" className="student-snapshot-more">See all {latestByClass.length} class results <ArrowRight size={14} /></Link>}
          </>}
  </section>
}
