import { useEffect, useMemo, useState } from 'react'
import { Download, FileBarChart2, UsersRound } from 'lucide-react'
import { supabase } from '../lib/supabase'

type ClassRow = { id: string; name: string; section: string | null }
type AttendanceRow = { session_id: string; session_title: string; session_started_at: string; student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; attendance_status: 'present' | 'absent'; checked_in_at: string | null }
type PublishedGradeRow = { student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; published_percentage: number | null; published_grade_label: string | null; is_passing: boolean | null; student_published_at: string | null }
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function TeacherReportsPage({ userId }: { userId: string }) {
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [classId, setClassId] = useState('')
  const [reportView, setReportView] = useState<'attendance' | 'grades'>('attendance')
  const [fromDate, setFromDate] = useState(() => {
    const date = new Date(); date.setDate(date.getDate() - 30)
    return localDate(date)
  })
  const [throughDate, setThroughDate] = useState(() => localDate(new Date()))
  const [rows, setRows] = useState<AttendanceRow[]>([])
  const [gradeRows, setGradeRows] = useState<PublishedGradeRow[]>([])
  const [loadingClasses, setLoadingClasses] = useState(true)
  const [loadingRows, setLoadingRows] = useState(false)
  const [loadingGrades, setLoadingGrades] = useState(false)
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
    if (!client || !classId || reportView !== 'attendance') { setRows([]); return }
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
  }, [classId, fromDate, throughDate, reportView])

  useEffect(() => {
    const client = supabase
    if (!client || !classId || reportView !== 'grades') { setGradeRows([]); return }
    let active = true
    setLoadingGrades(true)
    setError('')
    client.rpc('get_teacher_published_grade_report', { target_class: classId }).then(({ data, error: loadError }) => {
      if (!active) return
      if (loadError) { setError(loadError.message); setGradeRows([]) }
      else setGradeRows((data ?? []) as PublishedGradeRow[])
      setLoadingGrades(false)
    })
    return () => { active = false }
  }, [classId, reportView])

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

  const exportGradesCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Class', 'Student ID', 'Student name', 'Published percentage', 'Grade', 'Result', 'Published at'],
      ...gradeRows.map(row => [selectedClass?.name ?? '', row.student_number ?? '', [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '), row.published_percentage ?? '', row.published_grade_label ?? '', row.is_passing ? 'Passing' : 'Not passing', row.student_published_at ? new Date(row.student_published_at).toLocaleString() : ''])]
    const blobUrl = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = blobUrl; link.download = `quorvia-published-grades-${classId.slice(0, 8)}.csv`; link.click(); URL.revokeObjectURL(blobUrl)
  }

  const passingGrades = gradeRows.filter(row => row.is_passing).length
  const averageGrade = gradeRows.length ? gradeRows.reduce((total, row) => total + Number(row.published_percentage ?? 0), 0) / gradeRows.length : null

  return <div className="page-content teacher-reports-page">
    <header className="teacher-reports-heading"><div><span className="section-kicker">TEACHER WORKSPACE</span><h1>Class reports</h1><p>Review published grades and attendance records for your classes.</p></div><span className="teacher-reports-mark"><FileBarChart2 size={21} /></span></header>
    <div className="teacher-report-tabs" role="tablist" aria-label="Report type">
      <button type="button" role="tab" aria-selected={reportView === 'attendance'} className={reportView === 'attendance' ? 'active' : ''} onClick={() => setReportView('attendance')}>Attendance</button>
      <button type="button" role="tab" aria-selected={reportView === 'grades'} className={reportView === 'grades' ? 'active' : ''} onClick={() => setReportView('grades')}>Published grades</button>
    </div>
    {error && <div className="inline-error" role="alert">{error}{error.includes('get_class_attendance_report') && <span> Apply SQL step 20 from the supabase folder to enable attendance reports.</span>}{error.includes('get_teacher_published_grade_report') && <span> Apply SQL step 58 from the supabase folder to enable published grade reports.</span>}</div>}
    <section className="teacher-report-panel">
      <div className={`teacher-report-toolbar ${reportView === 'grades' ? 'grades-view' : ''}`}>
        <label>Class<select value={classId} onChange={event => setClassId(event.target.value)} disabled={loadingClasses || !classes.length}><option value="">{loadingClasses ? 'Loading classes…' : 'Choose a class'}</option>{classes.map(item => <option value={item.id} key={item.id}>{item.name}{item.section ? ` · ${item.section}` : ''}</option>)}</select></label>
        {reportView === 'attendance' && <><label>From<input type="date" value={fromDate} onChange={event => { const nextFrom = event.target.value; setFromDate(nextFrom); if (throughDate && throughDate < nextFrom) setThroughDate(nextFrom) }} /></label><label>Through<input type="date" min={fromDate || undefined} value={throughDate} onChange={event => setThroughDate(event.target.value)} /></label><button type="button" className="teacher-report-export" onClick={exportCsv} disabled={!rows.length || loadingRows}><Download size={15} /> Export CSV</button></>}
        {reportView === 'grades' && <button type="button" className="teacher-report-export" onClick={exportGradesCsv} disabled={!gradeRows.length || loadingGrades}><Download size={15} /> Export grades CSV</button>}
      </div>
      {reportView === 'attendance' ? <>
        <div className="teacher-report-summary"><article><span>COMPLETED SESSIONS</span><strong>{loadingRows || loadingClasses ? '…' : sessionCount}</strong><small>{selectedClass?.name ?? 'Selected class'}</small></article><article><span>PRESENT CHECK-INS</span><strong>{loadingRows ? '…' : presentCount}</strong><small>Recorded attendance</small></article><article><span>ABSENCES</span><strong>{loadingRows ? '…' : absentCount}</strong><small>Across completed sessions</small></article><article><span>ATTENDANCE RATE</span><strong>{loadingRows ? '…' : attendanceRate === null ? '—' : `${attendanceRate}%`}</strong><small>Present / recorded status</small></article></div>
        <div className="teacher-report-table-heading"><div><span className="section-kicker">ATTENDANCE DETAIL</span><h2>{selectedClass ? `${selectedClass.name}${selectedClass.section ? ` · ${selectedClass.section}` : ''}` : 'Choose a class'}</h2></div><span className="teacher-report-row-count"><UsersRound size={14} />{rows.length} records</span></div>
        {loadingRows || loadingClasses ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading the attendance report…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>No classes yet</strong><p>Classes assigned to you will appear here.</p></div> : rows.length ? <div className="teacher-report-table-wrap"><table className="teacher-report-table"><thead><tr><th>Date</th><th>Session</th><th>Student</th><th>Student ID</th><th>Status</th><th>Check-in</th></tr></thead><tbody>{rows.map((row, index) => <tr key={`${row.session_id}-${row.student_id}-${index}`}><td>{new Date(row.session_started_at).toLocaleDateString()}</td><td>{row.session_title}</td><td>{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td>{row.student_number ?? '—'}</td><td><span className={`teacher-report-status ${row.attendance_status}`}>{row.attendance_status}</span></td><td>{row.checked_in_at ? new Date(row.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}</td></tr>)}</tbody></table></div> : <div className="teacher-report-empty"><strong>No completed attendance sessions</strong><p>Try a wider date range or start attendance sessions for this class.</p></div>}
      </> : <>
        <div className="teacher-report-summary"><article><span>STUDENTS WITH PUBLISHED GRADES</span><strong>{loadingGrades || loadingClasses ? '…' : gradeRows.length}</strong><small>{selectedClass?.name ?? 'Selected class'}</small></article><article><span>PASSING</span><strong>{loadingGrades ? '…' : passingGrades}</strong><small>Published result</small></article><article><span>NOT PASSING</span><strong>{loadingGrades ? '…' : gradeRows.length - passingGrades}</strong><small>Published result</small></article><article><span>CLASS AVERAGE</span><strong>{loadingGrades ? '…' : averageGrade === null ? '—' : `${averageGrade.toFixed(1)}%`}</strong><small>Published grades</small></article></div>
        <div className="teacher-report-table-heading"><div><span className="section-kicker">PUBLISHED GRADE DETAIL</span><h2>{selectedClass ? `${selectedClass.name}${selectedClass.section ? ` · ${selectedClass.section}` : ''}` : 'Choose a class'}</h2></div><span className="teacher-report-row-count"><UsersRound size={14} />{gradeRows.length} students</span></div>
        {loadingGrades || loadingClasses ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading published grades…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>No classes yet</strong><p>Classes assigned to you will appear here.</p></div> : gradeRows.length ? <div className="teacher-report-table-wrap"><table className="teacher-report-table"><thead><tr><th>Student</th><th>Student ID</th><th>Published %</th><th>Grade</th><th>Result</th><th>Published</th></tr></thead><tbody>{gradeRows.map(row => <tr key={row.student_id}><td>{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td>{row.student_number ?? '—'}</td><td>{row.published_percentage === null ? '—' : `${Number(row.published_percentage).toFixed(1)}%`}</td><td>{row.published_grade_label ?? '—'}</td><td><span className={`teacher-report-status ${row.is_passing ? 'present' : 'absent'}`}>{row.is_passing ? 'Passing' : 'Not passing'}</span></td><td>{row.student_published_at ? new Date(row.student_published_at).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div> : <div className="teacher-report-empty"><strong>No grades have been published yet</strong><p>Published class grades will appear here after you compute and release them.</p></div>}
      </>}
    </section>
  </div>
}
