import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CheckCircle2, Download, GraduationCap, Printer, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

type AcademicRecord = {
  class_id: string
  class_name: string
  class_section: string | null
  subject_name: string | null
  academic_year_name: string | null
  semester_name: string | null
  grading_period_id: string | null
  grading_period_name: string | null
  grading_period_sequence: number | null
  assignment_percentage: number | null
  assessment_percentage: number | null
  overall_percentage: number
  grade_label: string
  is_passing: boolean
  published_at: string
}

const pct = (value: number | null) => value === null ? '—' : `${Number(value).toFixed(1)}%`

export function AcademicRecordsPage({ userId }: { userId: string }) {
  const [records, setRecords] = useState<AcademicRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [periodFilter, setPeriodFilter] = useState('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!supabase) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    setLoading(true)
    supabase.rpc('get_student_academic_records').then(({ data, error: loadError }) => {
      if (!active) return
      if (loadError) setError(loadError.message)
      else { setRecords((data ?? []) as AcademicRecord[]); setError('') }
      setLoading(false)
    })
    return () => { active = false }
  }, [userId])

  const classOptions = useMemo(() => Array.from(new Map(records.map(record => [record.class_id, record.class_name])).entries()), [records])
  const periodOptions = useMemo(() => Array.from(new Set(records.map(record => record.grading_period_name ?? 'All periods'))), [records])
  const filtered = useMemo(() => records.filter(record => {
    const matchesClass = classFilter === 'all' || record.class_id === classFilter
    const matchesPeriod = periodFilter === 'all' || (record.grading_period_name ?? 'All periods') === periodFilter
    const searchText = `${record.class_name} ${record.class_section ?? ''} ${record.subject_name ?? ''} ${record.academic_year_name ?? ''} ${record.grading_period_name ?? 'All periods'}`.toLowerCase()
    return matchesClass && matchesPeriod && searchText.includes(search.trim().toLowerCase())
  }), [records, classFilter, periodFilter, search])
  const passingCount = filtered.filter(record => record.is_passing).length
  const classProgress = useMemo(() => records
    .filter(record => classFilter !== 'all' && record.class_id === classFilter && record.grading_period_id)
    .sort((a, b) => (a.grading_period_sequence ?? 0) - (b.grading_period_sequence ?? 0)
      || new Date(a.published_at).getTime() - new Date(b.published_at).getTime()), [records, classFilter])
  const exportCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const rows = [['Class', 'Subject', 'Academic year', 'Semester', 'Grading period', 'Assignments', 'Quizzes and exams', 'Overall', 'Grade', 'Result', 'Published'],
      ...filtered.map(record => [record.class_name, record.subject_name, record.academic_year_name, record.semester_name, record.grading_period_name ?? 'All periods', pct(record.assignment_percentage), pct(record.assessment_percentage), pct(record.overall_percentage), record.grade_label, record.is_passing ? 'Passing' : 'Not passing', new Date(record.published_at).toLocaleString()])]
    const url = URL.createObjectURL(new Blob([`\uFEFF${rows.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'quorvia-academic-records.csv'; link.click(); URL.revokeObjectURL(url)
  }

  return <div className="page-content academic-records-page">
    <header className="academic-records-heading"><div><span className="section-kicker">STUDENT PORTAL</span><h1>Academic records</h1><p>Your teachers’ published grade snapshots across classes and grading periods.</p></div><div className="academic-record-actions"><button type="button" className="academic-records-export" disabled={!filtered.length} onClick={exportCsv}><Download size={15} /> Export records</button><button type="button" className="academic-records-export academic-record-print" disabled={!filtered.length} onClick={() => window.print()}><Printer size={15} /> Print / save PDF</button></div></header>
    {error && <div className="inline-error" role="alert">{error}{error.includes('get_student_academic_records') && <span> Apply SQL step 24 from the supabase folder to enable this view.</span>}</div>}
    <div className="academic-records-summary"><article><span>PUBLISHED RECORDS</span><strong>{loading ? '…' : records.length}</strong><small>Across your classes</small></article><article><span>CLASSES WITH GRADES</span><strong>{loading ? '…' : classOptions.length}</strong><small>Published academic records</small></article><article><span>PASSING RESULTS</span><strong>{loading ? '…' : passingCount}</strong><small>In the current results</small></article></div>
    {classFilter !== 'all' && <GradeProgressChart records={classProgress} className={classOptions.find(([id]) => id === classFilter)?.[1] ?? 'Selected class'} loading={loading} />}
    <section className="academic-records-panel"><div className="academic-records-panel-heading"><div><span className="section-kicker">GRADE HISTORY</span><h2>Published results</h2><p>Only results your teacher has published are shown.</p></div><span className="academic-records-mark"><GraduationCap size={19} /></span></div>
      <div className="academic-records-filters"><label className="academic-records-search"><Search size={15} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search class or school year" /></label><label><span>Class</span><select value={classFilter} onChange={event => setClassFilter(event.target.value)}><option value="all">All classes</option>{classOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label><span>Period</span><select value={periodFilter} onChange={event => setPeriodFilter(event.target.value)}><option value="all">All periods</option>{periodOptions.filter(period => period !== 'All periods').map(period => <option key={period} value={period}>{period}</option>)}</select></label></div>
      {loading ? <div className="academic-records-empty"><span className="loading-mark" /><p>Loading your academic records…</p></div> : filtered.length ? <div className="academic-records-list">{filtered.map((record, index) => <article className="academic-record-card" key={`${record.class_id}-${record.grading_period_id ?? 'overall'}-${index}`}><div className="academic-record-main"><div className="academic-record-class"><h3>{record.class_name}{record.class_section ? <span> · {record.class_section}</span> : null}</h3><p>{[record.subject_name, record.academic_year_name, record.semester_name].filter(Boolean).join(' · ') || 'Class grade record'}</p></div><span className={`academic-record-period ${record.grading_period_id ? '' : 'is-overall'}`}>{record.grading_period_id && record.grading_period_sequence ? `${record.grading_period_sequence}. ` : ''}{record.grading_period_name ?? 'All periods'}</span><div className="academic-record-grade"><strong>{pct(record.overall_percentage)}</strong><span className={`gradebook-grade-pill ${record.is_passing ? 'passing' : 'not-passing'}`}>{record.grade_label} · {record.is_passing ? 'Passing' : 'Not passing'}</span></div></div><div className="academic-record-breakdown"><span>Assignments <b>{pct(record.assignment_percentage)}</b></span><span>Quizzes & exams <b>{pct(record.assessment_percentage)}</b></span><small>Published {new Date(record.published_at).toLocaleDateString()}</small><Link to={`/classes/${record.class_id}`}>Open class <ArrowRight size={13} /></Link></div></article>)}</div> : <div className="academic-records-empty"><span className="academic-record-empty-icon"><CheckCircle2 size={19} /></span><strong>{records.length ? 'No records match these filters' : 'No grades have been published yet'}</strong><p>{records.length ? 'Clear a filter or search term to see your published results.' : 'When a teacher publishes your class grades, each result will appear here.'}</p></div>}
    </section>
  </div>
}

function GradeProgressChart({ records, className, loading }: { records: AcademicRecord[]; className: string; loading: boolean }) {
  const width = 720
  const height = 230
  const left = 42
  const right = 20
  const top = 18
  const bottom = 42
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const points = records.map((record, index) => ({
    record,
    x: records.length === 1 ? left + plotWidth / 2 : left + index * plotWidth / (records.length - 1),
    y: top + (100 - Number(record.overall_percentage)) * plotHeight / 100,
  }))
  const polyline = points.map(point => `${point.x},${point.y}`).join(' ')

  return <section className="academic-progress-chart"><header><div><span className="section-kicker">GRADE TREND</span><h2>{className}</h2><p>Published overall grade by grading period.</p></div>{points.length > 0 && <span className="academic-progress-latest">Latest <strong>{Number(points.at(-1)?.record.overall_percentage).toFixed(1)}%</strong></span>}</header>
    {loading ? <div className="academic-progress-empty"><span className="loading-mark" />Loading grade trend…</div>
      : records.length < 2 ? <div className="academic-progress-empty">Published grades for at least two grading periods are needed to show a trend.</div>
        : <div className="academic-progress-plot"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Published grade trend for ${className}`}>
          {[0, 25, 50, 75, 100].map(value => { const y = top + (100 - value) * plotHeight / 100; return <g key={value}><line x1={left} x2={width - right} y1={y} y2={y} className="academic-progress-gridline" /><text x={left - 8} y={y + 3} textAnchor="end" className="academic-progress-axis">{value}%</text></g> })}
          <polyline points={polyline} className="academic-progress-line" />
          {points.map(point => <g key={point.record.grading_period_id}><circle cx={point.x} cy={point.y} r="5" className="academic-progress-point"><title>{point.record.grading_period_name}: {Number(point.record.overall_percentage).toFixed(1)}%</title></circle><text x={point.x} y={height - 16} textAnchor="middle" className="academic-progress-label">{point.record.grading_period_sequence ? `${point.record.grading_period_sequence}. ` : ''}{point.record.grading_period_name}</text></g>)}
        </svg></div>}
  </section>
}
