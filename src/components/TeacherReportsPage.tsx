import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ClipboardList, Download, FileBarChart2, Printer, RefreshCw, RotateCcw, UsersRound, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'

type ClassRow = { id: string; name: string; section: string | null; subject_id: string | null; subject_name: string | null }
type AttendanceRow = { session_id: string; session_title: string; session_started_at: string; student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; attendance_status: 'present' | 'absent'; checked_in_at: string | null }
type PublishedGradeRow = { student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; published_percentage: number | null; published_grade_label: string | null; is_passing: boolean | null; student_published_at: string | null }
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function TeacherReportsPage({ userId }: { userId: string }) {
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [classId, setClassId] = useState('')
  const [reportView, setReportView] = useState<'attendance' | 'grades'>('attendance')
  const [attendanceStatus, setAttendanceStatus] = useState<'all' | 'present' | 'absent'>('all')
  const [studentSearch, setStudentSearch] = useState('')
  const [gradeStatus, setGradeStatus] = useState<'all' | 'passing' | 'not-passing' | 'unavailable'>('all')
  const [gradeStudentSearch, setGradeStudentSearch] = useState('')
  const [defaultDateRange] = useState(() => {
    const today = new Date()
    const start = new Date(today); start.setDate(start.getDate() - 30)
    return { from: localDate(start), through: localDate(today) }
  })
  const [fromDate, setFromDate] = useState(defaultDateRange.from)
  const [throughDate, setThroughDate] = useState(defaultDateRange.through)
  const [rows, setRows] = useState<AttendanceRow[]>([])
  const [gradeRows, setGradeRows] = useState<PublishedGradeRow[]>([])
  const [loadingClasses, setLoadingClasses] = useState(true)
  const [loadingRows, setLoadingRows] = useState(false)
  const [loadingGrades, setLoadingGrades] = useState(false)
  const [error, setError] = useState('')
  const [classesError, setClassesError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [attendanceDetailsOpen, setAttendanceDetailsOpen] = useState(false)
  const attendanceDialogRef = useRef<HTMLElement>(null)
  const attendanceDialogCloseRef = useRef<HTMLButtonElement>(null)
  const attendanceScope = useRef('')
  const gradesScope = useRef('')

  useEffect(() => {
    if (!attendanceDetailsOpen || reportView !== 'attendance') return
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = attendanceDialogRef.current
    const closeButton = attendanceDialogCloseRef.current
    closeButton?.focus()
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setAttendanceDetailsOpen(false)
        return
      }
      if (event.key !== 'Tab' || !dialog) return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      if (!focusable.length) { event.preventDefault(); return }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault(); last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault(); first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previouslyFocused?.isConnected) previouslyFocused.focus()
    }
  }, [attendanceDetailsOpen, reportView])

  useEffect(() => {
    const client = supabase
    if (!client) { setLoadingClasses(false); setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    setLoadingClasses(true)
    const loadClasses = async () => {
      try {
        const { data, error: loadError } = await client.from('classes').select('id,name,section,subject_id').order('name')
        if (!active) return
        if (loadError) { setClassesError(loadError.message); setError(loadError.message) }
        else {
          const classRows = (data ?? []) as Omit<ClassRow, 'subject_name'>[]
          const subjectIds = [...new Set(classRows.map(item => item.subject_id).filter((id): id is string => Boolean(id)))]
          const subjectNames = new Map<string, string>()
          if (subjectIds.length) {
            const { data: subjectRows } = await client.from('subjects').select('id,name').in('id', subjectIds)
            for (const subject of subjectRows ?? []) subjectNames.set(subject.id, subject.name)
          }
          if (!active) return
          const visible: ClassRow[] = classRows.map(item => ({ ...item, subject_name: item.subject_id ? subjectNames.get(item.subject_id) ?? null : null }))
          setClassesError('')
          setClasses(visible)
          setClassId(current => current && visible.some(item => item.id === current) ? current : visible[0]?.id ?? '')
        }
      } catch (cause) {
        if (active) {
          const message = cause instanceof Error ? cause.message : 'Could not load your classes.'
          setClassesError(message); setError(message)
        }
      } finally {
        if (active) setLoadingClasses(false)
      }
    }
    void loadClasses()
    const channel = client.channel(`teacher-report-classes-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'classes', filter: `teacher_id=eq.${userId}` }, () => void loadClasses())
      .subscribe()
    return () => { active = false; void client.removeChannel(channel) }
  }, [refreshVersion, userId])

  useEffect(() => {
    const client = supabase
    const scope = classId && reportView === 'attendance' ? `${classId}|${fromDate}|${throughDate}` : ''
    const scopeChanged = attendanceScope.current !== scope
    if (scopeChanged) { attendanceScope.current = scope; setRows([]) }
    if (!client || !scope) { setLoadingRows(false); return }
    let active = true
    let pending = false
    let refreshQueued = false
    const load = async (showLoading: boolean) => {
      if (pending) { refreshQueued = true; return }
      pending = true
      if (showLoading) { if (scopeChanged || !rows.length) setLoadingRows(true); setError('') }
      try {
        const { data, error: loadError } = await client.rpc('get_class_attendance_report', { target_class: classId, from_date: fromDate || null, through_date: throughDate || null })
        if (active) {
          if (loadError) setError(loadError.message)
          else { setRows((data ?? []) as AttendanceRow[]); setError('') }
          setLoadingRows(false)
        }
      } catch (cause) {
        if (active) { setError(cause instanceof Error ? cause.message : 'Could not load the attendance report.'); setLoadingRows(false) }
      } finally {
        pending = false
        if (refreshQueued && active) { refreshQueued = false; void load(false) }
      }
    }
    const refresh = () => { if (document.visibilityState === 'visible') void load(false) }
    void load(true)
    const channel = client.channel(`teacher-attendance-report-${classId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'attendance_sessions', filter: `class_id=eq.${classId}` }, refresh)
      .subscribe()
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); void client.removeChannel(channel) }
  }, [classId, fromDate, refreshVersion, throughDate, reportView])

  useEffect(() => {
    const client = supabase
    const scope = classId && reportView === 'grades' ? classId : ''
    const scopeChanged = gradesScope.current !== scope
    if (scopeChanged) { gradesScope.current = scope; setGradeRows([]) }
    if (!client || !scope) { setLoadingGrades(false); return }
    let active = true
    let pending = false
    let refreshQueued = false
    const load = async (showLoading: boolean) => {
      if (pending) { refreshQueued = true; return }
      pending = true
      if (showLoading) { if (scopeChanged || !gradeRows.length) setLoadingGrades(true); setError('') }
      try {
        const { data, error: loadError } = await client.rpc('get_teacher_published_grade_report', { target_class: classId })
        if (active) {
          if (loadError) setError(loadError.message)
          else { setGradeRows((data ?? []) as PublishedGradeRow[]); setError('') }
          setLoadingGrades(false)
        }
      } catch (cause) {
        if (active) { setError(cause instanceof Error ? cause.message : 'Could not load the published grade report.'); setLoadingGrades(false) }
      } finally {
        pending = false
        if (refreshQueued && active) { refreshQueued = false; void load(false) }
      }
    }
    const refresh = () => { if (document.visibilityState === 'visible') void load(false) }
    void load(true)
    const channel = client.channel(`teacher-grade-report-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_published_grades', filter: `class_id=eq.${classId}` }, refresh)
      .subscribe()
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); void client.removeChannel(channel) }
  }, [classId, refreshVersion, reportView])

  const refreshReports = () => {
    setRefreshing(true)
    setError('')
    setClassesError('')
    setLoadingClasses(true)
    if (reportView === 'attendance') setLoadingRows(true)
    else setLoadingGrades(true)
    setRefreshVersion(version => version + 1)
  }
  useEffect(() => {
    if (refreshing && !loadingClasses && !loadingRows && !loadingGrades) setRefreshing(false)
  }, [loadingClasses, loadingGrades, loadingRows, refreshing])
  const resetReportFilters = () => {
    if (reportView === 'attendance') {
      setFromDate(defaultDateRange.from)
      setThroughDate(defaultDateRange.through)
      setStudentSearch('')
      setAttendanceStatus('all')
    } else {
      setGradeStudentSearch('')
      setGradeStatus('all')
    }
  }
  const handleReportTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement)
    if (currentIndex < 0) return
    const nextIndex = event.key === 'ArrowRight' ? (currentIndex + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (currentIndex - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
    if (nextIndex < 0) return
    event.preventDefault()
    const nextTab = tabs[nextIndex]
    setReportView(nextTab.dataset.reportTab === 'grades' ? 'grades' : 'attendance')
    nextTab.focus()
  }
  const hasActiveFilters = reportView === 'attendance'
    ? fromDate !== defaultDateRange.from || throughDate !== defaultDateRange.through || attendanceStatus !== 'all' || studentSearch.trim() !== ''
    : gradeStatus !== 'all' || gradeStudentSearch.trim() !== ''

  const sessionCount = useMemo(() => new Set(rows.map(row => row.session_id)).size, [rows])
  const presentCount = rows.filter(row => row.attendance_status === 'present').length
  const absentCount = rows.length - presentCount
  const attendanceRate = rows.length ? Math.round(presentCount / rows.length * 100) : null
  const selectedClass = classes.find(item => item.id === classId)
  const visibleAttendanceRows = useMemo(() => {
    const query = studentSearch.trim().toLocaleLowerCase()
    return rows.filter(row => {
      const name = [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ').toLocaleLowerCase()
      const matchesStatus = attendanceStatus === 'all' || row.attendance_status === attendanceStatus
      const matchesStudent = !query || name.includes(query) || (row.student_number ?? '').toLocaleLowerCase().includes(query)
      return matchesStatus && matchesStudent
    })
  }, [rows, attendanceStatus, studentSearch])
  const visibleGradeRows = useMemo(() => {
    const query = gradeStudentSearch.trim().toLocaleLowerCase()
    return gradeRows.filter(row => {
      const name = [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ').toLocaleLowerCase()
      const matchesStatus = gradeStatus === 'all' || (gradeStatus === 'passing' ? row.is_passing === true : gradeStatus === 'not-passing' ? row.is_passing === false : row.is_passing === null)
      const matchesStudent = !query || name.includes(query) || (row.student_number ?? '').toLocaleLowerCase().includes(query)
      return matchesStatus && matchesStudent
    })
  }, [gradeRows, gradeStatus, gradeStudentSearch])
  const exportCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Subject', 'Class', 'Date', 'Session', 'Student ID', 'Student name', 'Status', 'Checked in'],
      ...visibleAttendanceRows.map(row => [selectedClass?.subject_name ?? '', selectedClass?.name ?? '', new Date(row.session_started_at).toLocaleDateString(), row.session_title, row.student_number ?? '', [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '), row.attendance_status, row.checked_in_at ? new Date(row.checked_in_at).toLocaleString() : ''])]
    const blobUrl = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = blobUrl; link.download = `quorvia-attendance-${classId.slice(0, 8)}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
  }

  const exportGradesCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Subject', 'Class', 'Student ID', 'Student name', 'Published percentage', 'Grade', 'Result', 'Published at'],
      ...visibleGradeRows.map(row => [selectedClass?.subject_name ?? '', selectedClass?.name ?? '', row.student_number ?? '', [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '), row.published_percentage ?? '', row.published_grade_label ?? '', row.is_passing === null ? 'Result unavailable' : row.is_passing ? 'Passing' : 'Not passing', row.student_published_at ? new Date(row.student_published_at).toLocaleString() : ''])]
    const blobUrl = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = blobUrl; link.download = `quorvia-published-grades-${classId.slice(0, 8)}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
  }

  const printAttendanceDetails = () => {
    const className = 'printing-teacher-attendance-report'
    const cleanup = () => document.body.classList.remove(className)
    document.body.classList.add(className)
    window.addEventListener('afterprint', cleanup, { once: true })
    window.print()
    window.setTimeout(cleanup, 60_000)
  }
  const printReport = () => {
    if (reportView === 'attendance' && visibleAttendanceRows.length) {
      setAttendanceDetailsOpen(true)
      window.setTimeout(printAttendanceDetails, 150)
    } else window.print()
  }

  const passingGrades = gradeRows.filter(row => row.is_passing === true).length
  const notPassingGrades = gradeRows.filter(row => row.is_passing === false).length
  const unavailableGrades = gradeRows.filter(row => row.is_passing === null).length
  const percentages = gradeRows.map(row => row.published_percentage).filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  const averageGrade = percentages.length ? percentages.reduce((total, value) => total + value, 0) / percentages.length : null

  return <div className="page-content teacher-reports-page">
    <header className="teacher-reports-heading"><div><span className="section-kicker">TEACHER WORKSPACE</span><h1>Class reports</h1><p>View published grades and attendance for your classes.</p></div><div className="teacher-reports-heading-actions"><Button type="button" variant="outline" onClick={printReport} disabled={loadingClasses || loadingRows || loadingGrades || !classId}><Printer size={15} /> Print / Save PDF</Button><Button type="button" variant="outline" onClick={refreshReports} disabled={loadingClasses || loadingRows || loadingGrades}><RefreshCw size={15} className={refreshing ? 'teacher-report-refreshing' : ''} /> Refresh</Button><span className="teacher-reports-mark"><FileBarChart2 size={21} /></span></div></header>
    <div className="teacher-report-tabs" role="tablist" aria-label="Report type" onKeyDown={handleReportTabKeyDown}>
      <button type="button" id="teacher-report-tab-attendance" data-report-tab="attendance" aria-controls="teacher-report-content" role="tab" tabIndex={reportView === 'attendance' ? 0 : -1} aria-selected={reportView === 'attendance'} className={reportView === 'attendance' ? 'active' : ''} onClick={() => setReportView('attendance')}>Attendance</button>
      <button type="button" id="teacher-report-tab-grades" data-report-tab="grades" aria-controls="teacher-report-content" role="tab" tabIndex={reportView === 'grades' ? 0 : -1} aria-selected={reportView === 'grades'} className={reportView === 'grades' ? 'active' : ''} onClick={() => { setAttendanceDetailsOpen(false); setReportView('grades') }}>Published grades</button>
    </div>
    {error && <div className="inline-error" role="alert">{error}{error.includes('get_class_attendance_report') && <span> Apply SQL step 20 from the supabase folder to enable attendance reports.</span>}{error.includes('get_teacher_published_grade_report') && <span> Apply SQL step 58 from the supabase folder to enable published grade reports.</span>}</div>}
    <section id="teacher-report-content" className="teacher-report-panel" role="tabpanel" aria-labelledby={reportView === 'attendance' ? 'teacher-report-tab-attendance' : 'teacher-report-tab-grades'} tabIndex={0}>
      <div className={`teacher-report-toolbar ${reportView === 'grades' ? 'grades-view' : ''}`}>
        <label>Class<select value={classId} onChange={event => setClassId(event.target.value)} disabled={loadingClasses || !classes.length}><option value="">{loadingClasses ? 'Loading classes…' : 'Choose a class'}</option>{classes.map(item => <option value={item.id} key={item.id}>{item.subject_name ? `${item.subject_name} · ` : ''}{item.name}{item.section ? ` · ${item.section}` : ''}</option>)}</select></label>
        {reportView === 'attendance' && <><label>From<input type="date" value={fromDate} onChange={event => { const nextFrom = event.target.value; setFromDate(nextFrom); if (throughDate && throughDate < nextFrom) setThroughDate(nextFrom) }} /></label><label>Through<input type="date" min={fromDate || undefined} value={throughDate} onChange={event => setThroughDate(event.target.value)} /></label><label>Status<select value={attendanceStatus} onChange={event => setAttendanceStatus(event.target.value as 'all' | 'present' | 'absent')}><option value="all">All statuses</option><option value="present">Present</option><option value="absent">Absent</option></select></label><label>Find student<input type="search" value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="Name or Student ID" /></label><button type="button" className="teacher-report-export" onClick={exportCsv} disabled={!visibleAttendanceRows.length || loadingRows}><Download size={15} /> Export CSV</button></>}
        {reportView === 'grades' && <><label>Find student<input type="search" value={gradeStudentSearch} onChange={event => setGradeStudentSearch(event.target.value)} placeholder="Name or Student ID" /></label><label>Result<select value={gradeStatus} onChange={event => setGradeStatus(event.target.value as typeof gradeStatus)}><option value="all">All results</option><option value="passing">Passing</option><option value="not-passing">Not passing</option><option value="unavailable">Result unavailable</option></select></label><button type="button" className="teacher-report-export" onClick={exportGradesCsv} disabled={!visibleGradeRows.length || loadingGrades}><Download size={15} /> Export grades CSV</button></>}
      </div>
      {hasActiveFilters && <div className="teacher-report-filter-status"><span>Filtered results are shown below.</span><Button type="button" size="sm" variant="ghost" onClick={resetReportFilters}><RotateCcw size={14} /> Clear filters</Button></div>}
      {reportView === 'attendance' ? <>
        <div className="teacher-report-summary"><article><span>COMPLETED SESSIONS</span><strong>{loadingRows || (loadingClasses && !classes.length) ? '…' : sessionCount}</strong><small>{selectedClass ? `${selectedClass.subject_name ? `${selectedClass.subject_name} · ` : ''}${selectedClass.name}` : 'Selected class'}</small></article><article><span>PRESENT CHECK-INS</span><strong>{loadingRows ? '…' : presentCount}</strong><small>Recorded attendance</small></article><article><span>ABSENCES</span><strong>{loadingRows ? '…' : absentCount}</strong><small>Across completed sessions</small></article><article><span>ATTENDANCE RATE</span><strong>{loadingRows ? '…' : attendanceRate === null ? '—' : `${attendanceRate}%`}</strong><small>Present / recorded status</small></article></div>
        <div className="teacher-report-table-heading"><div><span className="section-kicker">ATTENDANCE DETAIL</span><h2>{selectedClass?.subject_name ?? selectedClass?.name ?? 'Choose a class'}</h2>{selectedClass?.subject_name && <small className="teacher-report-modal-class">{selectedClass.name}{selectedClass.section ? ` · ${selectedClass.section}` : ''}</small>}<small className="teacher-report-period">{fromDate || throughDate ? `${fromDate || 'All dates'} to ${throughDate || 'Today'}` : 'All dates'}</small></div><span className="teacher-report-row-count"><UsersRound size={14} />{visibleAttendanceRows.length}{visibleAttendanceRows.length !== rows.length ? ` of ${rows.length}` : ''} records</span></div>
        {((loadingRows || loadingClasses) && !rows.length && !classes.length) ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading the attendance report…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>{classesError ? 'Could not load your classes' : 'No classes yet'}</strong><p>{classesError ? 'Check your connection, then use Refresh to try again.' : 'Classes assigned to you will appear here.'}</p></div> : visibleAttendanceRows.length ? <Button type="button" variant="outline" className="teacher-attendance-details-open" onClick={() => setAttendanceDetailsOpen(true)} disabled={!visibleAttendanceRows.length}><ClipboardList size={15} /> View attendance details</Button> : (loadingRows || loadingClasses) ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading the attendance report…</p></div> : <div className="teacher-report-empty"><strong>No attendance records match these filters</strong><p>Clear the student search, choose All statuses, or try a wider date range.</p></div>}
      </> : <>
        <div className="teacher-report-summary"><article><span>STUDENTS WITH PUBLISHED GRADES</span><strong>{loadingGrades || loadingClasses ? '…' : gradeRows.length}</strong><small>{selectedClass ? `${selectedClass.subject_name ? `${selectedClass.subject_name} · ` : ''}${selectedClass.name}` : 'Selected class'}</small></article><article><span>PASSING</span><strong>{loadingGrades ? '…' : passingGrades}</strong><small>Evaluated result</small></article><article><span>NOT PASSING</span><strong>{loadingGrades ? '…' : notPassingGrades}</strong><small>Evaluated result</small></article><article><span>CLASS AVERAGE</span><strong>{loadingGrades ? '…' : averageGrade === null ? '—' : `${averageGrade.toFixed(1)}%`}</strong><small>{percentages.length ? `Based on ${percentages.length} result${percentages.length === 1 ? '' : 's'}` : 'No percentages available'}</small></article></div>
        {!loadingGrades && unavailableGrades > 0 && <p className="teacher-report-unavailable-note">{unavailableGrades} {unavailableGrades === 1 ? 'result is' : 'results are'} awaiting an available pass/fail status. Use the Result filter to review them.</p>}
        <div className="teacher-report-table-heading"><div><span className="section-kicker">PUBLISHED GRADE DETAIL</span><h2>{selectedClass?.subject_name ?? selectedClass?.name ?? 'Choose a class'}</h2>{selectedClass?.subject_name && <small className="teacher-report-modal-class">{selectedClass.name}{selectedClass.section ? ` · ${selectedClass.section}` : ''}</small>}<small className="teacher-report-period">Published overall class grades</small></div><span className="teacher-report-row-count"><UsersRound size={14} />{visibleGradeRows.length}{visibleGradeRows.length !== gradeRows.length ? ` of ${gradeRows.length}` : ''} students</span></div>
        {((loadingGrades || loadingClasses) && !gradeRows.length && !classes.length) ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading published grades…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>{classesError ? 'Could not load your classes' : 'No classes yet'}</strong><p>{classesError ? 'Check your connection, then use Refresh to try again.' : 'Classes assigned to you will appear here.'}</p></div> : visibleGradeRows.length ? <div className="teacher-report-table-wrap" role="region" tabIndex={0} aria-label="Published grade report records"><table className="teacher-report-table teacher-grades-table"><thead><tr><th>Student</th><th>Student ID</th><th>Published %</th><th>Grade</th><th>Result</th><th>Published</th></tr></thead><tbody>{visibleGradeRows.map(row => <tr key={row.student_id}><td data-label="Student">{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td data-label="Student ID">{row.student_number ?? '—'}</td><td data-label="Published %">{row.published_percentage === null ? '—' : `${Number(row.published_percentage).toFixed(1)}%`}</td><td data-label="Grade">{row.published_grade_label ?? '—'}</td><td data-label="Result"><span className={`teacher-report-status ${row.is_passing === null ? 'unavailable' : row.is_passing ? 'present' : 'absent'}`}>{row.is_passing === null ? 'Unavailable' : row.is_passing ? 'Passing' : 'Not passing'}</span></td><td data-label="Published">{row.student_published_at ? new Date(row.student_published_at).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div> : (loadingGrades || loadingClasses) ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading published grades…</p></div> : <div className="teacher-report-empty"><strong>{gradeRows.length ? 'No published grades match these filters' : 'No grades have been published yet'}</strong><p>{gradeRows.length ? 'Clear the student search or result filter to see all published grades.' : 'Published class grades will appear here after you compute and release them.'}</p></div>}
      </>}
    </section>
    {attendanceDetailsOpen && reportView === 'attendance' && createPortal(<div className="classwork-modal-backdrop teacher-report-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setAttendanceDetailsOpen(false) }}><section ref={attendanceDialogRef} className="classwork-modal teacher-report-attendance-modal" role="dialog" aria-modal="true" aria-labelledby="teacher-attendance-details-title" aria-describedby="teacher-attendance-details-summary"><div className="classwork-modal-heading"><div><span className="section-kicker">ATTENDANCE DETAILS</span><h2 id="teacher-attendance-details-title">{selectedClass?.subject_name ?? selectedClass?.name ?? 'Choose a class'}</h2><p className="teacher-report-modal-class">{selectedClass ? `${selectedClass.name}${selectedClass.section ? ` · ${selectedClass.section}` : ''}` : 'Class details'}</p></div><button ref={attendanceDialogCloseRef} type="button" className="icon-button teacher-report-modal-close" aria-label="Close attendance details" onClick={() => setAttendanceDetailsOpen(false)}><X size={18} /></button></div><div id="teacher-attendance-details-summary" className="teacher-report-modal-summary"><span>{fromDate || throughDate ? `${fromDate || 'All dates'} through ${throughDate || 'Today'}` : 'All dates'} · {visibleAttendanceRows.length} attendance {visibleAttendanceRows.length === 1 ? 'record' : 'records'}</span><Button type="button" size="sm" variant="outline" onClick={printAttendanceDetails}><Printer size={14} /> Print / Save PDF</Button></div><div className="teacher-report-table-wrap" role="region" tabIndex={0} aria-label="Attendance details for selected class"><table className="teacher-report-table teacher-attendance-table"><thead><tr><th>Date</th><th>Session</th><th>Student</th><th>Student ID</th><th>Status</th><th>Check-in</th></tr></thead><tbody>{visibleAttendanceRows.map((row, index) => <tr key={`${row.session_id}-${row.student_id}-${index}`}><td data-label="Date">{new Date(row.session_started_at).toLocaleDateString()}</td><td data-label="Session">{row.session_title}</td><td data-label="Student">{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td data-label="Student ID">{row.student_number ?? '—'}</td><td data-label="Status"><span className={`teacher-report-status ${row.attendance_status}`}>{row.attendance_status}</span></td><td data-label="Check-in">{row.checked_in_at ? new Date(row.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}</td></tr>)}</tbody></table></div></section></div>, document.body)}
  </div>
}
