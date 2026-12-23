import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Camera, CalendarCheck2, CheckCircle2, Download, LockKeyhole, QrCode, RefreshCw, UserRound, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { makeQrMatrix, shortIdToUuid, uuidToShortId } from '../lib/qr'
import { Button } from './ui/button'

type Attendee = { student_id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null; checked_in_at: string }
type AttendanceSession = { id: string; title: string; starts_at: string; expires_at: string; ended_at: string | null; created_at: string; current_code: string | null; my_checked_in_at: string | null; present_count: number; attendees: Attendee[] }
type AttendanceReportRow = { session_id: string; session_title: string; session_started_at: string; student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; attendance_status: 'present' | 'absent'; checked_in_at: string | null }
const missingAttendanceRpc = (code?: string) => code === 'PGRST202' || code === '42883'

export function AttendancePanel({ classId, canManage, checkinLink, onCheckinLinkConsumed, focusSessionId, onSessionFocusConsumed }: { classId: string; canManage: boolean; checkinLink: string | null; onCheckinLinkConsumed: () => void; focusSessionId: string | null; onSessionFocusConsumed: () => void }) {
  const [sessions, setSessions] = useState<AttendanceSession[]>([])
  const [reportRows, setReportRows] = useState<AttendanceReportRow[]>([])
  const [fromDate, setFromDate] = useState('')
  const [throughDate, setThroughDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [historyRefresh, setHistoryRefresh] = useState(0)
  const [scanSessionId, setScanSessionId] = useState<string | null>(null)
  const [clock, setClock] = useState(Date.now())
  const handledLink = useRef('')
  const loadSequence = useRef(0)

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    if (!supabase) { setLoading(false); setRefreshing(false); setError('Quorvia is not connected to the school workspace.'); return }
    setRefreshing(true)
    try {
      const [sessionResult, reportResult] = await Promise.all([
        supabase.rpc('get_class_attendance', { target_class: classId }),
        canManage ? supabase.rpc('get_class_attendance_report', { target_class: classId, from_date: fromDate || null, through_date: throughDate || null }) : Promise.resolve({ data: [], error: null }),
      ])
      if (!isLatest()) return
      const messages: string[] = []
      if (sessionResult.error) messages.push(sessionResult.error.code === 'PGRST202' || sessionResult.error.code === '42883'
        ? 'Attendance sessions are not set up yet. Apply Supabase SQL step 19.'
        : 'Could not refresh attendance sessions. Check your connection and try again.')
      else setSessions((sessionResult.data ?? []) as AttendanceSession[])
      if (reportResult.error) messages.push(reportResult.error.code === 'PGRST202' || reportResult.error.code === '42883'
        ? 'Attendance reports are not set up yet. Apply Supabase SQL step 20.'
        : 'Could not refresh the attendance report. Check your connection and try again.')
      else setReportRows((reportResult.data ?? []) as AttendanceReportRow[])
      setError(messages.join(' '))
    } catch {
      if (isLatest()) setError('Could not load class attendance. Check your connection and refresh the page.')
    } finally {
      if (isLatest()) { setLoading(false); setRefreshing(false) }
    }
  }, [canManage, classId, fromDate, throughDate])

  useEffect(() => {
    void load()
    return () => { loadSequence.current += 1 }
  }, [load])
  useEffect(() => {
    if (!focusSessionId || loading) return
    const target = document.getElementById(`attendance-session-${focusSessionId}`)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
      target.focus({ preventScroll: true })
    }
    onSessionFocusConsumed()
  }, [focusSessionId, loading, onSessionFocusConsumed, sessions])
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    const timer = window.setInterval(() => void load(), 30000)
    if (!supabase) return () => window.clearInterval(timer)
    const client = supabase
    const channel = client.channel(`attendance-roster-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_sessions', filter: `class_id=eq.${classId}` }, () => void load())
    if (canManage) channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'attendance_records' }, () => void load())
    channel.subscribe()
    return () => { window.clearInterval(timer); void client.removeChannel(channel) }
  }, [canManage, classId, load])

  const createSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: createError } = await supabase.rpc('start_attendance_session', {
        target_class: classId,
        session_title: String(form.get('title') ?? '').trim(),
        duration_minutes: Number(form.get('duration_minutes')),
      })
      if (createError) setError(missingAttendanceRpc(createError.code)
        ? 'Attendance is not set up yet. Apply Supabase SQL step 19, then try again.'
        : createError.code === '42501'
          ? 'Only the assigned teacher can start attendance for this class.'
          : createError.code === '23514'
            ? 'This class is archived. Reopen it before starting attendance.'
            : createError.code === '22023'
              ? 'Enter a session title and choose a duration from 1 to 180 minutes.'
              : 'Attendance could not be started. Check your connection and try again.')
      else { formElement.reset(); setNotice('Attendance session started. Share the live code with your class.'); await load() }
    } catch {
      setError('Attendance could not be started. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const checkIn = async (event: FormEvent<HTMLFormElement>, session: AttendanceSession) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const code = String(new FormData(formElement).get('code') ?? '').trim()
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: checkError } = await supabase.rpc('check_in_attendance', { target_session: session.id, entered_code: code })
      if (checkError) { setError(missingAttendanceRpc(checkError.code)
        ? 'Attendance check-in is not set up yet. Apply Supabase SQL step 19.'
        : checkError.code === '28000'
          ? 'Your sign-in session expired. Log in again, then retry check-in.'
          : checkError.code === '42501'
            ? 'Only an active student enrolled in this class can check in.'
            : 'Check-in could not be completed. Check your connection and try again.'); return }
      const result = data as { success: boolean; message: string }
      if (!result.success) { setError(result.message); return }
      setNotice(result.message); setHistoryRefresh(value => value + 1); formElement.reset(); await load()
    } catch {
      setError('Check-in could not be completed. Your code is still here; check your connection and try again.')
    } finally { setBusy(false) }
  }

  const checkInQr = async (session: AttendanceSession, scannedValue: string) => {
    if (!supabase) return
    try {
      const scannedUrl = new URL(scannedValue)
      const [shortSession, code, extra] = (scannedUrl.searchParams.get('a') ?? '').split('.')
      const shortClass = scannedUrl.searchParams.get('c')
      if (!shortSession || !shortClass || !code || extra
        || shortIdToUuid(shortSession) !== session.id
        || shortIdToUuid(shortClass) !== classId
        || !/^\d{6}$/.test(code)) {
        setError('This QR code is not for the active attendance session in this class.')
        setScanSessionId(null)
        return
      }
      setBusy(true); setError(''); setNotice('')
      const { data, error: checkError } = await supabase.rpc('check_in_attendance', { target_session: session.id, entered_code: code })
      setBusy(false); setScanSessionId(null)
      if (checkError) { setError(missingAttendanceRpc(checkError.code)
        ? 'Attendance check-in is not set up yet. Apply Supabase SQL step 19.'
        : checkError.code === '28000'
          ? 'Your sign-in session expired. Log in again, then scan the code again.'
          : checkError.code === '42501'
            ? 'Only an active student enrolled in this class can check in.'
            : 'Check-in could not be completed. Try the rotating 6-digit code instead.'); return }
      const result = data as { success: boolean; message: string }
      if (!result.success) { setError(result.message); return }
      setNotice(result.message); setHistoryRefresh(value => value + 1); await load()
    } catch {
      setBusy(false); setScanSessionId(null)
      setError('Could not read this attendance QR. Use the rotating 6-digit code shown by your teacher.')
    }
  }

  useEffect(() => {
    if (!checkinLink || handledLink.current === checkinLink || !supabase) return
    handledLink.current = checkinLink
    const [sessionId, code, extra] = checkinLink.split('.')
    const consume = async () => {
      setBusy(true); setError(''); setNotice('')
      try {
        if (!sessionId || !code || extra) setError('This attendance QR link is invalid.')
        else {
          const { data, error: checkError } = await supabase!.rpc('check_in_attendance', { target_session: sessionId, entered_code: code })
          if (checkError) setError(missingAttendanceRpc(checkError.code)
            ? 'Attendance check-in is not set up yet. Apply Supabase SQL step 19.'
            : checkError.code === '28000'
              ? 'Your sign-in session expired. Log in again, then scan the code again.'
              : checkError.code === '42501'
                ? 'Only an active student enrolled in this class can check in.'
                : 'Check-in could not be completed. Try the rotating 6-digit code instead.')
          else {
            const result = data as { success: boolean; message: string }
            if (result.success) { setNotice(result.message); setHistoryRefresh(value => value + 1) } else setError(result.message)
          }
        }
      } catch {
        setError('Could not process this attendance QR link. Try the rotating 6-digit code instead.')
      } finally {
        setBusy(false)
        onCheckinLinkConsumed()
        await load()
      }
    }
    void consume()
  }, [checkinLink, load, onCheckinLinkConsumed])

  const endSession = async (session: AttendanceSession) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: endError } = await supabase.rpc('end_attendance_session', { target_session: session.id })
      if (endError) setError(missingAttendanceRpc(endError.code)
        ? 'Attendance is not set up yet. Apply Supabase SQL step 19, then try again.'
        : endError.code === '42501'
          ? 'Only the assigned teacher can end this attendance session.'
          : 'This session may already be closed. Refresh attendance and try again.')
      else { setNotice('Attendance session ended.'); await load() }
    } catch {
      setError('Attendance could not be ended. Check your connection and refresh the session list.')
    } finally { setBusy(false) }
  }

  const exportReport = () => {
    const csvCell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const rows = [
      ['Date', 'Session', 'Student ID', 'Student name', 'Status', 'Checked in at'],
      ...reportRows.map(row => [
        new Date(row.session_started_at).toLocaleDateString(), row.session_title, row.student_number ?? '',
        [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '), row.attendance_status,
        row.checked_in_at ? new Date(row.checked_in_at).toLocaleString() : '',
      ]),
    ]
    const blob = new Blob([`\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = `quorvia-attendance-${classId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click(); URL.revokeObjectURL(url)
  }

  const isOpen = (session: AttendanceSession) => !session.ended_at && new Date(session.expires_at).getTime() > clock
  const secondsToCodeRefresh = Math.max(0, 30 - Math.floor((clock / 1000) % 30))

  return <section className="attendance-panel">
    <div className="classwork-header"><div><div className="eyebrow eyebrow-dark">CLASS ATTENDANCE</div><h2>Attendance</h2><p>{canManage ? 'Start a secure check-in session and review who is present.' : 'Check in with the rotating code shown by your teacher.'}</p></div><div className="attendance-header-actions"><div className="classwork-count">{sessions.length} sessions</div><Button type="button" size="sm" variant="outline" className="attendance-refresh-button" disabled={loading || refreshing || busy} onClick={() => void load()}><RefreshCw size={14} className={refreshing ? 'attendance-refreshing' : ''} />{refreshing ? 'Refreshing' : 'Refresh'}</Button></div></div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {canManage && <form className="panel attendance-create" onSubmit={createSession}><div className="attendance-create-copy"><span className="attendance-icon"><CalendarCheck2 size={18} /></span><div><strong>Take attendance</strong><span>Students must be enrolled and enter a short-lived code.</span></div></div><label>Session title<input name="title" maxLength={120} required placeholder="Monday homeroom" /></label><label>Duration<select name="duration_minutes" defaultValue="15"><option value="5">5 minutes</option><option value="10">10 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">1 hour</option></select></label><Button disabled={busy}><CalendarCheck2 size={15} /> Start session</Button></form>}
    {canManage && <section className="panel attendance-report"><div className="attendance-report-heading"><div><span className="section-kicker">CLASS RECORDS</span><h3>Attendance report</h3><p>Completed sessions, with present and absent students.</p></div><Button size="sm" variant="outline" disabled={reportRows.length === 0} onClick={exportReport}><Download size={14} /> Export CSV</Button></div><div className="attendance-report-filters"><label>From<input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} /></label><label>Through<input type="date" value={throughDate} onChange={event => setThroughDate(event.target.value)} /></label><button type="button" className="attendance-clear-filter" onClick={() => { setFromDate(''); setThroughDate('') }}>Clear dates</button></div><div className="attendance-report-summary"><div><span>SESSIONS</span><strong>{new Set(reportRows.map(row => row.session_id)).size}</strong></div><div><span>PRESENT</span><strong>{reportRows.filter(row => row.attendance_status === 'present').length}</strong></div><div><span>ABSENT</span><strong>{reportRows.filter(row => row.attendance_status === 'absent').length}</strong></div><div><span>ATTENDANCE RATE</span><strong>{reportRows.length ? `${Math.round(reportRows.filter(row => row.attendance_status === 'present').length / reportRows.length * 100)}%` : '—'}</strong></div></div>{reportRows.length === 0 ? <p className="attendance-report-empty">No completed sessions match this date range.</p> : <div className="attendance-report-scroll"><table className="attendance-report-table"><thead><tr><th>Date</th><th>Session</th><th>Student</th><th>Student ID</th><th>Status</th><th>Check-in time</th></tr></thead><tbody>{reportRows.map((row, index) => <tr key={`${row.session_id}-${row.student_id}-${index}`}><td>{new Date(row.session_started_at).toLocaleDateString()}</td><td>{row.session_title}</td><td>{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td>{row.student_number ?? '—'}</td><td><span className={`attendance-report-status ${row.attendance_status}`}>{row.attendance_status}</span></td><td>{row.checked_in_at ? new Date(row.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}</td></tr>)}</tbody></table></div>}</section>}
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading attendance…</p></div> : sessions.length === 0 ? <div className="attendance-empty"><span><CalendarCheck2 size={20} /></span><strong>No attendance sessions yet</strong><p>{canManage ? 'Start a session when your class is ready.' : 'Your teacher has not opened attendance for this class yet.'}</p></div> : <div className="attendance-session-list">{sessions.map(session => <article id={`attendance-session-${session.id}`} tabIndex={-1} className="panel attendance-session-card" key={session.id}>
      <div className="attendance-session-heading"><div><span className={`attendance-status ${isOpen(session) ? 'open' : ''}`}><i /> {isOpen(session) ? 'Session open' : session.ended_at ? 'Ended by teacher' : 'Session closed'}</span><h3>{session.title}</h3><p>Closes {new Date(session.expires_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {session.present_count} present</p></div><span className="attendance-session-date">{new Date(session.starts_at).toLocaleDateString()}</span></div>
      {canManage ? <>{isOpen(session) && session.current_code && <div className="attendance-code-display"><span>SCAN TO CHECK IN</span><AttendanceQr classId={classId} sessionId={session.id} code={session.current_code} /><span className="attendance-code-backup-label">Or enter the rotating code</span><strong aria-label={`Current code ${session.current_code}`}>{session.current_code}</strong><small><RefreshCw size={12} /> Refreshes in {secondsToCodeRefresh}s</small></div>}<div className="attendance-roster">{session.attendees.length ? session.attendees.map(student => <div className="attendance-roster-row" key={student.student_id}><span className="attendance-person-icon"><UserRound size={14} /></span><div><strong>{[student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ')}</strong><small>{student.student_number ? `ID ${student.student_number}` : 'Student'}</small></div><time>{new Date(student.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></div>) : <p className="attendance-no-records">No students have checked in yet.</p>}</div>{!session.ended_at && <Button variant="outline" size="sm" disabled={busy} onClick={() => void endSession(session)}><LockKeyhole size={14} /> {isOpen(session) ? 'End session' : 'Finalize attendance'}</Button>}</> : session.my_checked_in_at ? <div className="attendance-checked-in"><CheckCircle2 size={18} /><span><strong>You are checked in</strong><small>{new Date(session.my_checked_in_at).toLocaleString()}</small></span></div> : isOpen(session) ? <><div className="attendance-student-checkin-actions"><form className="attendance-checkin" onSubmit={event => void checkIn(event, session)}><label>6-digit code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} minLength={6} required placeholder="000000" aria-label="6-digit attendance code" /></label><Button disabled={busy}>Check in</Button></form><Button type="button" variant="outline" className="attendance-qr-scan" disabled={busy} onClick={() => setScanSessionId(scanSessionId === session.id ? null : session.id)}><Camera size={15} /> Scan QR code</Button></div>{scanSessionId === session.id && <AttendanceQrScanner onScan={value => void checkInQr(session, value)} onClose={() => setScanSessionId(null)} />}</> : <p className="attendance-closed-note">This session is closed. Ask your teacher if you were unable to check in.</p>}
    </article>)}</div>}
    {!canManage && <StudentAttendanceHistory classId={classId} refreshKey={historyRefresh} />}
  </section>
}

type StudentAttendanceRow = { session_id: string; session_title: string; session_started_at: string; attendance_status: 'present' | 'absent'; checked_in_at: string | null }

function StudentAttendanceHistory({ classId, refreshKey }: { classId: string; refreshKey: number }) {
  const [rows, setRows] = useState<StudentAttendanceRow[]>([])
  const [fromDate, setFromDate] = useState('')
  const [throughDate, setThroughDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notificationRefresh, setNotificationRefresh] = useState(0)

  useEffect(() => {
    const client = supabase
    if (!client) return
    const refresh = () => setNotificationRefresh(value => value + 1)
    const channel = client.channel(`student-attendance-history-${classId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `class_id=eq.${classId}` }, payload => {
        if ((payload.new as { event_key?: string }).event_key?.startsWith('attendance-result:')) refresh()
      })
      .subscribe()
    window.addEventListener('focus', refresh)
    return () => { window.removeEventListener('focus', refresh); void client.removeChannel(channel) }
  }, [classId])

  useEffect(() => {
    const client = supabase
    if (!client) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    setLoading(true)
    setError('')
    const load = async () => {
      try {
        const { data, error: requestError } = await client.rpc('get_student_class_attendance_history', { target_class: classId, from_date: fromDate || null, through_date: throughDate || null })
        if (!active) return
        if (requestError) setError(requestError.message)
        else { setError(''); setRows((data ?? []) as StudentAttendanceRow[]) }
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : 'Could not load your attendance history.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [classId, refreshKey, notificationRefresh, fromDate, throughDate])

  const present = rows.filter(row => row.attendance_status === 'present').length
  const absent = rows.length - present
  const exportCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Date', 'Session', 'Status', 'Checked in'], ...rows.map(row => [new Date(row.session_started_at).toLocaleString(), row.session_title, row.attendance_status, row.checked_in_at ? new Date(row.checked_in_at).toLocaleString() : ''])]
    const url = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = `quorvia-my-attendance-${classId.slice(0, 8)}.csv`; link.click(); URL.revokeObjectURL(url)
  }

  return <section className="attendance-student-history"><header><div><span className="section-kicker">MY CLASS RECORD</span><h3>Attendance history</h3><p>Sessions held after your class enrollment.</p></div><div className="attendance-student-history-actions"><Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => setNotificationRefresh(value => value + 1)}><RefreshCw size={13} className={loading ? 'attendance-refreshing' : ''} /> Refresh</Button><Button className="attendance-student-history-export" size="sm" variant="outline" disabled={!rows.length || loading} onClick={exportCsv}><Download size={13} /> Export CSV</Button></div></header>
    <div className="attendance-student-history-filters"><label>From<input type="date" value={fromDate} onChange={event => { const next = event.target.value; setRows([]); setFromDate(next); if (throughDate && throughDate < next) setThroughDate(next) }} /></label><label>Through<input type="date" min={fromDate || undefined} value={throughDate} onChange={event => { setRows([]); setThroughDate(event.target.value) }} /></label><button type="button" disabled={!fromDate && !throughDate} onClick={() => { setRows([]); setFromDate(''); setThroughDate('') }}>Clear dates</button></div>
    {error && <div className="attendance-student-history-empty attendance-student-history-error" role="alert"><span>Could not load your history. {error.includes('get_student_class_attendance_history') ? 'Apply SQL step 30 from the supabase folder.' : error}{rows.length > 0 && ' Showing the last loaded records.'}</span><Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => setNotificationRefresh(value => value + 1)}><RefreshCw size={13} /> Try again</Button></div>}
    {loading && rows.length === 0 ? <div className="attendance-student-history-empty"><span className="loading-mark" />Loading your attendance history...</div>
      : rows.length ? <><div className="attendance-student-history-stats"><div><span>SESSIONS</span><strong>{rows.length}</strong></div><div><span>PRESENT</span><strong className="present">{present}</strong></div><div><span>ABSENT</span><strong className="absent">{absent}</strong></div><div><span>ATTENDANCE</span><strong>{Math.round(present / rows.length * 100)}%</strong></div></div><div className="attendance-student-history-list">{rows.map(row => <article key={row.session_id}><span className={`attendance-student-history-status ${row.attendance_status}`}>{row.attendance_status}</span><div><strong>{row.session_title}</strong><small>{new Date(row.session_started_at).toLocaleString()}</small></div><span className="attendance-student-checkin">{row.checked_in_at ? `Checked in ${new Date(row.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'No check-in recorded'}</span></article>)}</div></>
          : !error && <div className="attendance-student-history-empty"><CalendarCheck2 size={18} /><strong>{fromDate || throughDate ? 'No sessions in this date range' : 'No completed sessions yet'}</strong><span>{fromDate || throughDate ? 'Try a wider range or clear the date filters.' : 'Your attendance history will appear after a session ends.'}</span></div>}
  </section>
}

function AttendanceQr({ classId, sessionId, code }: { classId: string; sessionId: string; code: string }) {
  const encodedLink = useMemo(() => {
    const url = new URL(window.location.origin)
    url.searchParams.set('a', `${uuidToShortId(sessionId)}.${code}`)
    url.searchParams.set('c', uuidToShortId(classId))
    return url.toString()
  }, [classId, code, sessionId])
  const matrix = useMemo(() => {
    try { return makeQrMatrix(encodedLink) } catch { return null }
  }, [encodedLink])
  if (!matrix) return <p className="attendance-qr-error">QR link is too long for this app address. Use the rotating code below.</p>
  const size = matrix.length
  const path = matrix.flatMap((row, y) => row.flatMap((dark, x) => dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : [])).join('')
  return <div className="attendance-qr-frame"><svg role="img" aria-label="Attendance QR code. Scan to check in." viewBox={`0 0 ${size + 8} ${size + 8}`} shapeRendering="crispEdges"><rect width={size + 8} height={size + 8} fill="#fff" /><path d={path} fill="#24111a" /></svg><small><QrCode size={12} /> Scan with your phone camera</small></div>
}

type BarcodeDetectorLike = { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> }
type BarcodeDetectorConstructor = new (options?: { formats: string[] }) => BarcodeDetectorLike

function AttendanceQrScanner({ onScan, onClose }: { onScan: (value: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const onScanRef = useRef(onScan)
  const [message, setMessage] = useState('Starting camera…')
  onScanRef.current = onScan

  useEffect(() => {
    let active = true
    let stream: MediaStream | null = null
    let frame = 0
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMessage('Camera access needs HTTPS and a supported browser. Scan the teacher QR with your phone Camera app or enter the rotating code.')
        return
      }
      const Detector = (window as Window & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        if (!active) { stream.getTracks().forEach(track => track.stop()); return }
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => undefined)
        }
        let detector: BarcodeDetectorLike | null = null
        try { if (Detector) detector = new Detector({ formats: ['qr_code'] }) } catch { /* use the bundled decoder below */ }
        let decodeQr = detector ? null : (await import('jsqr')).default
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!detector && !context) {
          setMessage('QR scanning is unavailable in this browser. Enter the rotating code shown by your teacher.')
          return
        }
        setMessage('Point your rear camera at the teacher’s QR code.')
        const nativeScanStartedAt = performance.now()
        const completeScan = (value: string) => {
          if (!active) return
          active = false
          stream?.getTracks().forEach(track => track.stop())
          onScanRef.current(value)
        }
        let lastFallbackScan = 0
        const scan = async () => {
          if (!active || !videoRef.current || videoRef.current.readyState < 2) { if (active) frame = window.requestAnimationFrame(() => void scan()); return }
          try {
            if (detector) {
              try {
                const codes = await detector.detect(videoRef.current)
                if (codes[0]?.rawValue) { completeScan(codes[0].rawValue); return }
                if (performance.now() - nativeScanStartedAt > 4000) {
                  detector = null
                  decodeQr ??= (await import('jsqr')).default
                  setMessage('Switching to compatible QR scanning. Keep the code inside the frame.')
                }
              } catch {
                detector = null
                decodeQr ??= (await import('jsqr')).default
              }
            }
            if (!detector && context && canvas && performance.now() - lastFallbackScan >= 120) {
              lastFallbackScan = performance.now()
              const video = videoRef.current
              const scale = Math.min(1, 720 / video.videoWidth)
              canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
              canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
              context.drawImage(video, 0, 0, canvas.width, canvas.height)
              const image = context.getImageData(0, 0, canvas.width, canvas.height)
              const code = decodeQr?.(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' })
              if (code?.data) { completeScan(code.data); return }
            }
          } catch { /* keep scanning while the camera adjusts */ }
          if (active) frame = window.requestAnimationFrame(() => void scan())
        }
        frame = window.requestAnimationFrame(() => void scan())
      } catch (error) {
        if (!active) return
        const name = error instanceof DOMException ? error.name : ''
        setMessage(name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser settings, or scan with the phone Camera app / enter the rotating code.'
          : 'Could not open the camera. Scan with the phone Camera app or enter the rotating code.')
      }
    }
    void start()
    return () => { active = false; window.cancelAnimationFrame(frame); stream?.getTracks().forEach(track => track.stop()) }
  }, [])

  return <div className="attendance-qr-scanner"><video ref={videoRef} playsInline muted aria-label="Camera QR scanner" /><p>{message}</p><small>Keep the whole QR code inside the frame and hold your phone steady.</small><Button type="button" variant="outline" size="sm" onClick={onClose}><X size={14} /> Close camera</Button></div>
}
