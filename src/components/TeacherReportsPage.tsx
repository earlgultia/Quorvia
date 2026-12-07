import { useEffect, useMemo, useState } from 'react'
import { Download, FileBarChart2, UsersRound } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { AttendancePeriodSummary } from './AttendancePeriodSummary'

type ClassRow = { id: string; name: string; section: string | null }
type AttendanceRow = { session_id: string; session_title: string; session_started_at: string; student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; attendance_status: 'present' | 'absent'; checked_in_at: string | null }
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function TeacherReportsPage({ userId }: { userId: string }) {
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [classId, setClassId] = useState('')
  const [fromDate, setFromDate] = useState(() => {
    const date = new Date(); date.setDate(date.getDate() - 30)
    return localDate(date)
  })
  const [throughDate, setThroughDate] = useState(() => localDate(new Date()))
  const [rows, setRows] = useState<AttendanceRow[]>([])
  const [loadingClasses, setLoadingClasses] = useState(true)
  const [loadingRows, setLoadingRows] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const client = supabase
    if (!client) { setLoadingClasses(false); setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    client.from('classes').select('id,name,section').order('name').then(({ data, error: loadError }) => {
      if (!active) return
      if (loadError) setError(loadError.message)
      else {
        const visible = (data ?? []) as ClassRow[]
        setClasses(visible)
        setClassId(current => current && visible.some(item => item.id === current) ? current : visible[0]?.id ?? '')
      }
      setLoadingClasses(false)
    })
    return () => { active = false }
  }, [userId])

  useEffect(() => {
    const client = supabase
    if (!client || !classId) { setRows([]); return }
    let active = true
    setLoadingRows(true)
    setError('')
    client.rpc('get_class_attendance_report', { target_class: classId, from_date: fromDate || null, through_date: throughDate || null })
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) { setError(loadError.message); setRows([]) }
        else setRows((data ?? []) as AttendanceRow[])
        setLoadingRows(false)
      })
    return () => { active = false }
  }, [classId, fromDate, throughDate])

  const sessionCount = useMemo(() => new Set(rows.map(row => row.session_id)).size, [rows])
  const presentCount = rows.filter(row => row.attendance_status === 'present').length
  const absentCount = rows.length - presentCount
  const attendanceRate = rows.length ? Math.round(presentCount / rows.length * 100) : null
  const selectedClass = classes.find(item => item.id === classId)
  const exportCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Class', 'Date', 'Session', 'Student ID', 'Student name', 'Status', 'Checked in'],
      ...rows.map(row => [selectedClass?.name ?? '', new Date(row.session_started_at).toLocaleDateString(), row.session_title, row.student_number ?? '', [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '), row.attendance_status, row.checked_in_at ? new Date(row.checked_in_at).toLocaleString() : ''])]
    const blobUrl = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = blobUrl; link.download = `quorvia-attendance-${classId.slice(0, 8)}.csv`; link.click(); URL.revokeObjectURL(blobUrl)
  }

  return <div className="page-content teacher-reports-page">
    <header className="teacher-reports-heading"><div><span className="section-kicker">TEACHER WORKSPACE</span><h1>Class reports</h1><p>Review attendance patterns and export class records for a selected date range.</p></div><span className="teacher-reports-mark"><FileBarChart2 size={21} /></span></header>
    {error && <div className="inline-error" role="alert">{error}{error.includes('get_class_attendance_report') && <span> Apply SQL step 20 from the supabase folder to enable attendance reports.</span>}</div>}
    <section className="teacher-report-panel"><div className="teacher-report-toolbar"><label>Class<select value={classId} onChange={event => setClassId(event.target.value)} disabled={loadingClasses || !classes.length}><option value="">{loadingClasses ? 'Loading classes…' : 'Choose a class'}</option>{classes.map(item => <option value={item.id} key={item.id}>{item.name}{item.section ? ` · ${item.section}` : ''}</option>)}</select></label><label>From<input type="date" value={fromDate} onChange={event => { const nextFrom = event.target.value; setFromDate(nextFrom); if (throughDate && throughDate < nextFrom) setThroughDate(nextFrom) }} /></label><label>Through<input type="date" min={fromDate || undefined} value={throughDate} onChange={event => setThroughDate(event.target.value)} /></label><button type="button" className="teacher-report-export" onClick={exportCsv} disabled={!rows.length || loadingRows}><Download size={15} /> Export CSV</button></div>
      <div className="teacher-report-summary"><article><span>COMPLETED SESSIONS</span><strong>{loadingRows || loadingClasses ? '…' : sessionCount}</strong><small>{selectedClass?.name ?? 'Selected class'}</small></article><article><span>PRESENT CHECK-INS</span><strong>{loadingRows ? '…' : presentCount}</strong><small>Recorded attendance</small></article><article><span>ABSENCES</span><strong>{loadingRows ? '…' : absentCount}</strong><small>Across completed sessions</small></article><article><span>ATTENDANCE RATE</span><strong>{loadingRows ? '…' : attendanceRate === null ? '—' : `${attendanceRate}%`}</strong><small>Present / recorded status</small></article></div>
      <div className="teacher-report-table-heading"><div><span className="section-kicker">ATTENDANCE DETAIL</span><h2>{selectedClass ? `${selectedClass.name}${selectedClass.section ? ` · ${selectedClass.section}` : ''}` : 'Choose a class'}</h2></div><span className="teacher-report-row-count"><UsersRound size={14} />{rows.length} records</span></div>
      {loadingRows || loadingClasses ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading the attendance report…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>No classes yet</strong><p>Classes assigned to you will appear here.</p></div> : rows.length ? <div className="teacher-report-table-wrap"><table className="teacher-report-table"><thead><tr><th>Date</th><th>Session</th><th>Student</th><th>Student ID</th><th>Status</th><th>Check-in</th></tr></thead><tbody>{rows.map((row, index) => <tr key={`${row.session_id}-${row.student_id}-${index}`}><td>{new Date(row.session_started_at).toLocaleDateString()}</td><td>{row.session_title}</td><td>{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td>{row.student_number ?? '—'}</td><td><span className={`teacher-report-status ${row.attendance_status}`}>{row.attendance_status}</span></td><td>{row.checked_in_at ? new Date(row.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}</td></tr>)}</tbody></table></div> : <div className="teacher-report-empty"><strong>No completed attendance sessions</strong><p>Try a wider date range or start attendance sessions for this class.</p></div>}
    </section>
    <AttendancePeriodSummary classId={classId} />
  </div>
}
