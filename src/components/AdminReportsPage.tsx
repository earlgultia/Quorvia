import { useEffect, useMemo, useState } from 'react'
import { Download, FileBarChart2, School, UsersRound } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { AttendancePeriodSummary } from './AttendancePeriodSummary'

type SchoolAttendanceRow = { class_id: string; class_name: string; class_section: string | null; session_id: string; session_title: string; session_started_at: string; student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; attendance_status: 'present' | 'absent'; checked_in_at: string | null }
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function AdminReportsPage() {
  const [rows, setRows] = useState<SchoolAttendanceRow[]>([])
  const [classFilter, setClassFilter] = useState('all')
  const [fromDate, setFromDate] = useState(() => { const date = new Date(); date.setDate(date.getDate() - 30); return localDate(date) })
  const [throughDate, setThroughDate] = useState(() => localDate(new Date()))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const client = supabase
    if (!client) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    setLoading(true)
    setError('')
    const load = async () => {
      try {
        const { data, error: loadError } = await client.rpc('get_school_attendance_report', { from_date: fromDate || null, through_date: throughDate || null })
        if (!active) return
        if (loadError) { setRows([]); setError(loadError.message) }
        else setRows((data ?? []) as SchoolAttendanceRow[])
      } catch (cause) {
        if (active) {
          setRows([])
          setError(cause instanceof Error ? cause.message : 'Could not load the school attendance report.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [fromDate, throughDate])

  const classes = useMemo(() => Array.from(new Map(rows.map(row => [row.class_id, `${row.class_name}${row.class_section ? ` · ${row.class_section}` : ''}`])).entries()), [rows])
  const filtered = useMemo(() => rows.filter(row => classFilter === 'all' || row.class_id === classFilter), [rows, classFilter])
  const sessionCount = useMemo(() => new Set(filtered.map(row => row.session_id)).size, [filtered])
  const present = filtered.filter(row => row.attendance_status === 'present').length
  const absent = filtered.length - present
  const rate = filtered.length ? Math.round(present / filtered.length * 100) : null

  const exportCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Class', 'Date', 'Session', 'Student ID', 'Student name', 'Status', 'Checked in'],
      ...filtered.map(row => [`${row.class_name}${row.class_section ? ` · ${row.class_section}` : ''}`, new Date(row.session_started_at).toLocaleDateString(), row.session_title, row.student_number ?? '', [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '), row.attendance_status, row.checked_in_at ? new Date(row.checked_in_at).toLocaleString() : ''])]
    const url = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = 'quorvia-school-attendance.csv'; link.click(); URL.revokeObjectURL(url)
  }

  return <div className="page-content admin-reports-page">
    <header className="admin-reports-heading"><div><span className="section-kicker">SUPER ADMIN WORKSPACE</span><h1>School reports</h1><p>Review attendance across classes and export a school-wide record for your selected dates.</p></div><span className="admin-reports-mark"><FileBarChart2 size={21} /></span></header>
    {error && <div className="inline-error" role="alert">{error}{error.includes('get_school_attendance_report') && <span> Apply SQL step 25 from the supabase folder to enable school-wide reports.</span>}</div>}
    <section className="admin-reports-panel"><div className="admin-reports-toolbar"><label>Class<select value={classFilter} onChange={event => setClassFilter(event.target.value)}><option value="all">All classes</option>{classes.map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label><label>From<input type="date" value={fromDate} onChange={event => { const next = event.target.value; setFromDate(next); if (throughDate && throughDate < next) setThroughDate(next) }} /></label><label>Through<input type="date" min={fromDate || undefined} value={throughDate} onChange={event => setThroughDate(event.target.value)} /></label><button type="button" className="admin-reports-export" disabled={!filtered.length || loading} onClick={exportCsv}><Download size={15} /> Export CSV</button></div>
      <div className="admin-reports-summary"><article><span>CLASSES WITH SESSIONS</span><strong>{loading ? '…' : classes.length}</strong><small>In selected date range</small></article><article><span>COMPLETED SESSIONS</span><strong>{loading ? '…' : sessionCount}</strong><small>Across selected classes</small></article><article><span>PRESENT CHECK-INS</span><strong>{loading ? '…' : present}</strong><small>Recorded attendance</small></article><article><span>ATTENDANCE RATE</span><strong>{loading ? '…' : rate === null ? '—' : `${rate}%`}</strong><small>{absent} absences recorded</small></article></div>
      <div className="admin-reports-table-heading"><div><span className="section-kicker">ATTENDANCE DETAIL</span><h2>{classFilter === 'all' ? 'All classes' : classes.find(([id]) => id === classFilter)?.[1] ?? 'Selected class'}</h2></div><span className="admin-reports-record-count"><UsersRound size={14} />{filtered.length} records</span></div>
      {loading ? <div className="admin-reports-empty"><span className="loading-mark" /><p>Loading school attendance…</p></div> : filtered.length ? <div className="admin-reports-table-wrap"><table className="admin-reports-table"><thead><tr><th>Class</th><th>Date</th><th>Session</th><th>Student</th><th>Student ID</th><th>Status</th><th>Check-in</th></tr></thead><tbody>{filtered.map((row, index) => <tr key={`${row.session_id}-${row.student_id}-${index}`}><td>{row.class_name}{row.class_section ? ` · ${row.class_section}` : ''}</td><td>{new Date(row.session_started_at).toLocaleDateString()}</td><td>{row.session_title}</td><td>{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td>{row.student_number ?? '—'}</td><td><span className={`admin-reports-status ${row.attendance_status}`}>{row.attendance_status}</span></td><td>{row.checked_in_at ? new Date(row.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}</td></tr>)}</tbody></table></div> : <div className="admin-reports-empty"><span className="admin-reports-empty-icon"><School size={19} /></span><strong>No completed attendance sessions found</strong><p>Try another date range or class filter. Attendance reports include completed or expired sessions.</p></div>}
    </section>
    <AttendancePeriodSummary schoolWide />
  </div>
}
