import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, Download, GraduationCap, Printer, RefreshCw, Search } from 'lucide-react'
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
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [search, setSearch] = useState('')
  const loadSequence = useRef(0)

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    setRefreshing(true)
    if (!supabase) { setLoading(false); setRefreshing(false); setError('Quorvia is not connected to the school workspace.'); return }
    try {
      const { data, error: loadError } = await supabase.rpc('get_student_academic_records')
      if (sequence !== loadSequence.current) return
      if (loadError) setError(loadError.message.includes('get_student_academic_records') ? 'Academic records are not available yet. Check the database setup, then try again.' : 'Could not refresh your academic records. Check your connection and try again.')
      else { setRecords(((data ?? []) as AcademicRecord[]).filter(record => !record.grading_period_id)); setError('') }
    } catch (cause) {
      if (sequence === loadSequence.current) setError('Could not refresh your academic records. Check your connection and try again.')
    } finally {
      if (sequence === loadSequence.current) { setLoading(false); setRefreshing(false) }
    }
  }, [])

  useEffect(() => {
    void load()
    if (!supabase) return
    let refreshTimer: number | undefined
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => void load(), 250)
    }
    const channel = supabase.channel(`student-academic-records-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_published_grades', filter: `student_id=eq.${userId}` }, refresh)
      .subscribe()
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      loadSequence.current += 1
      window.clearTimeout(refreshTimer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
      void supabase?.removeChannel(channel)
    }
  }, [load, userId])

  const classOptions = useMemo(() => Array.from(new Map(records.map(record => [record.class_id, record.class_name])).entries()), [records])
  const filtered = useMemo(() => records.filter(record => {
    const matchesClass = classFilter === 'all' || record.class_id === classFilter
    const searchText = `${record.class_name} ${record.class_section ?? ''} ${record.subject_name ?? ''}`.toLowerCase()
    return matchesClass && searchText.includes(search.trim().toLowerCase())
  }), [records, classFilter, search])
  const passingCount = filtered.filter(record => record.is_passing).length
  const hasActiveFilters = classFilter !== 'all' || Boolean(search.trim())
  const exportCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const rows = [['Class', 'Subject', 'Assignments', 'Quizzes and exams', 'Overall', 'Grade', 'Result', 'Published'],
      ...filtered.map(record => [record.class_name, record.subject_name, pct(record.assignment_percentage), pct(record.assessment_percentage), pct(record.overall_percentage), record.grade_label, record.is_passing ? 'Passing' : 'Not passing', new Date(record.published_at).toLocaleString()])]
    const url = URL.createObjectURL(new Blob([`\uFEFF${rows.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'quorvia-academic-records.csv'; link.click(); URL.revokeObjectURL(url)
  }

  return <div className="page-content academic-records-page">
    <header className="academic-records-heading"><div><span className="section-kicker">STUDENT PORTAL</span><h1>Academic records</h1><p>Published grade snapshots from your teachers across your classes.</p></div><div className="academic-record-actions"><button type="button" className="academic-records-export" disabled={!filtered.length} onClick={exportCsv}><Download size={15} /> Export records</button><button type="button" className="academic-records-export academic-record-print" disabled={!filtered.length} onClick={() => window.print()}><Printer size={15} /> Print / save PDF</button></div></header>
    {error && <div className="academic-records-error" role="alert"><span>{error}{error.includes('database setup') && <span> Apply SQL step 24 from the supabase folder to enable this view.</span>}</span><button type="button" onClick={() => void load()} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'teacher-report-refreshing' : ''} />{refreshing ? 'Refreshing…' : 'Try again'}</button></div>}
    <div className="academic-records-summary"><article><span>PUBLISHED RECORDS</span><strong>{loading ? '…' : records.length}</strong><small>Across your classes</small></article><article><span>CLASSES WITH GRADES</span><strong>{loading ? '…' : classOptions.length}</strong><small>Published academic records</small></article><article><span>PASSING RESULTS</span><strong>{loading ? '…' : passingCount}</strong><small>In the current results</small></article></div>
    <section className="academic-records-panel"><div className="academic-records-panel-heading"><div><span className="section-kicker">GRADE HISTORY</span><h2>Published results</h2><p>Only results your teacher has published are shown.</p></div><span className="academic-records-mark"><GraduationCap size={19} /></span></div>
      <div className="academic-records-filters"><label className="academic-records-search"><Search size={15} /><input aria-label="Search academic records" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search class or subject" /></label><label><span>Class</span><select aria-label="Filter records by class" value={classFilter} onChange={event => setClassFilter(event.target.value)}><option value="all">All classes</option>{classOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div><div className="academic-records-filter-status"><span>Showing {filtered.length} of {records.length} published records</span>{hasActiveFilters && <button type="button" onClick={() => { setSearch(''); setClassFilter('all') }}>Clear filters</button>}</div>
      {loading ? <div className="academic-records-empty"><span className="loading-mark" /><p>Loading your academic records…</p></div> : filtered.length ? <div className="academic-records-list">{filtered.map((record, index) => <article className="academic-record-card" key={`${record.class_id}-${record.grading_period_id ?? 'overall'}-${index}`}><div className="academic-record-main"><div className="academic-record-class"><h3>{record.class_name}{record.class_section ? <span> · {record.class_section}</span> : null}</h3><p>{record.subject_name || 'Class grade record'}</p></div><span className="academic-record-period is-overall">Published result</span><div className="academic-record-grade"><strong>{pct(record.overall_percentage)}</strong><span className={`gradebook-grade-pill ${record.is_passing ? 'passing' : 'not-passing'}`}>{record.grade_label} · {record.is_passing ? 'Passing' : 'Not passing'}</span></div></div><div className="academic-record-breakdown"><span>Assignments <b>{pct(record.assignment_percentage)}</b></span><span>Quizzes & exams <b>{pct(record.assessment_percentage)}</b></span><small>Published {new Date(record.published_at).toLocaleDateString()}</small><Link to={`/classes/${record.class_id}`}>Open class <ArrowRight size={13} /></Link></div></article>)}</div> : <div className="academic-records-empty"><span className="academic-record-empty-icon"><CheckCircle2 size={19} /></span><strong>{records.length ? 'No records match these filters' : 'No grades have been published yet'}</strong><p>{records.length ? 'Clear a filter or search term to see your published results.' : 'When a teacher publishes your class grades, each result will appear here.'}</p></div>}
    </section>
  </div>
}
