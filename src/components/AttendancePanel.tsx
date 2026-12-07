import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { CalendarCheck2, CheckCircle2, Download, LockKeyhole, QrCode, RefreshCw, UserRound } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { makeQrMatrix, uuidToShortId } from '../lib/qr'
import { Button } from './ui/button'

type Attendee = { student_id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null; checked_in_at: string }
type AttendanceSession = { id: string; title: string; starts_at: string; expires_at: string; ended_at: string | null; created_at: string; current_code: string | null; my_checked_in_at: string | null; present_count: number; attendees: Attendee[] }
type AttendanceReportRow = { session_id: string; session_title: string; session_started_at: string; student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; attendance_status: 'present' | 'absent'; checked_in_at: string | null }

export function AttendancePanel({ classId, canManage, checkinLink, onCheckinLinkConsumed }: { classId: string; canManage: boolean; checkinLink: string | null; onCheckinLinkConsumed: () => void }) {
  const [sessions, setSessions] = useState<AttendanceSession[]>([])
  const [reportRows, setReportRows] = useState<AttendanceReportRow[]>([])
  const [fromDate, setFromDate] = useState('')
  const [throughDate, setThroughDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [clock, setClock] = useState(Date.now())
  const handledLink = useRef('')

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    const [sessionResult, reportResult] = await Promise.all([
      supabase.rpc('get_class_attendance', { target_class: classId }),
      canManage ? supabase.rpc('get_class_attendance_report', { target_class: classId, from_date: fromDate || null, through_date: throughDate || null }) : Promise.resolve({ data: [], error: null }),
    ])
    if (sessionResult.error) setError(sessionResult.error.message)
    else if (reportResult.error) setError(reportResult.error.message)
    else setError('')
    setSessions((sessionResult.data ?? []) as AttendanceSession[])
    setReportRows((reportResult.data ?? []) as AttendanceReportRow[])
    setLoading(false)
  }, [canManage, classId, fromDate, throughDate])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    const timer = window.setInterval(() => void load(), 10000)
    return () => window.clearInterval(timer)
  }, [load])

  const createSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setBusy(true); setError(''); setNotice('')
    const { error: createError } = await supabase.rpc('start_attendance_session', {
      target_class: classId,
      session_title: String(form.get('title') ?? '').trim(),
      duration_minutes: Number(form.get('duration_minutes')),
    })
    setBusy(false)
    if (createError) setError(createError.message)
    else { formElement.reset(); setNotice('Attendance session started. Share the live code with your class.'); await load() }
  }

  const checkIn = async (event: FormEvent<HTMLFormElement>, session: AttendanceSession) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const code = String(new FormData(formElement).get('code') ?? '').trim()
    setBusy(true); setError(''); setNotice('')
    const { data, error: checkError } = await supabase.rpc('check_in_attendance', { target_session: session.id, entered_code: code })
    setBusy(false)
    if (checkError) { setError(checkError.message); return }
    const result = data as { success: boolean; message: string }
    if (!result.success) { setError(result.message); return }
    setNotice(result.message); formElement.reset(); await load()
  }

  useEffect(() => {
    if (!checkinLink || handledLink.current === checkinLink || !supabase) return
    handledLink.current = checkinLink
    const [sessionId, code, extra] = checkinLink.split('.')
    const consume = async () => {
      setBusy(true); setError(''); setNotice('')
      if (!sessionId || !code || extra) setError('This attendance QR link is invalid.')
      else {
        const { data, error: checkError } = await supabase!.rpc('check_in_attendance', { target_session: sessionId, entered_code: code })
        if (checkError) setError(checkError.message)
        else {
          const result = data as { success: boolean; message: string }
          if (result.success) setNotice(result.message); else setError(result.message)
        }
      }
      setBusy(false); onCheckinLinkConsumed(); await load()
    }
    void consume()
  }, [checkinLink, load, onCheckinLinkConsumed])

  const endSession = async (session: AttendanceSession) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { error: endError } = await supabase.rpc('end_attendance_session', { target_session: session.id })
    setBusy(false)
    if (endError) setError(endError.message); else { setNotice('Attendance session ended.'); await load() }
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
    <div className="classwork-header"><div><div className="eyebrow eyebrow-dark">CLASS ATTENDANCE</div><h2>Attendance</h2><p>{canManage ? 'Start a secure check-in session and review who is present.' : 'Check in with the rotating code shown by your teacher.'}</p></div><div className="classwork-count">{sessions.length} sessions</div></div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {canManage && <form className="panel attendance-create" onSubmit={createSession}><div className="attendance-create-copy"><span className="attendance-icon"><CalendarCheck2 size={18} /></span><div><strong>Take attendance</strong><span>Students must be enrolled and enter a short-lived code.</span></div></div><label>Session title<input name="title" maxLength={120} required placeholder="Monday homeroom" /></label><label>Duration<select name="duration_minutes" defaultValue="15"><option value="5">5 minutes</option><option value="10">10 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">1 hour</option></select></label><Button disabled={busy}><CalendarCheck2 size={15} /> Start session</Button></form>}
    {canManage && <section className="panel attendance-report"><div className="attendance-report-heading"><div><span className="section-kicker">CLASS RECORDS</span><h3>Attendance report</h3><p>Completed sessions, with present and absent students.</p></div><Button size="sm" variant="outline" disabled={reportRows.length === 0} onClick={exportReport}><Download size={14} /> Export CSV</Button></div><div className="attendance-report-filters"><label>From<input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} /></label><label>Through<input type="date" value={throughDate} onChange={event => setThroughDate(event.target.value)} /></label><button type="button" className="attendance-clear-filter" onClick={() => { setFromDate(''); setThroughDate('') }}>Clear dates</button></div><div className="attendance-report-summary"><div><span>SESSIONS</span><strong>{new Set(reportRows.map(row => row.session_id)).size}</strong></div><div><span>PRESENT</span><strong>{reportRows.filter(row => row.attendance_status === 'present').length}</strong></div><div><span>ABSENT</span><strong>{reportRows.filter(row => row.attendance_status === 'absent').length}</strong></div><div><span>ATTENDANCE RATE</span><strong>{reportRows.length ? `${Math.round(reportRows.filter(row => row.attendance_status === 'present').length / reportRows.length * 100)}%` : '—'}</strong></div></div>{reportRows.length === 0 ? <p className="attendance-report-empty">No completed sessions match this date range.</p> : <div className="attendance-report-scroll"><table className="attendance-report-table"><thead><tr><th>Date</th><th>Session</th><th>Student</th><th>Student ID</th><th>Status</th><th>Check-in time</th></tr></thead><tbody>{reportRows.map((row, index) => <tr key={`${row.session_id}-${row.student_id}-${index}`}><td>{new Date(row.session_started_at).toLocaleDateString()}</td><td>{row.session_title}</td><td>{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td>{row.student_number ?? '—'}</td><td><span className={`attendance-report-status ${row.attendance_status}`}>{row.attendance_status}</span></td><td>{row.checked_in_at ? new Date(row.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}</td></tr>)}</tbody></table></div>}</section>}
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading attendance…</p></div> : sessions.length === 0 ? <div className="attendance-empty"><span><CalendarCheck2 size={20} /></span><strong>No attendance sessions yet</strong><p>{canManage ? 'Start a session when your class is ready.' : 'Your teacher has not opened attendance for this class yet.'}</p></div> : <div className="attendance-session-list">{sessions.map(session => <article className="panel attendance-session-card" key={session.id}>
      <div className="attendance-session-heading"><div><span className={`attendance-status ${isOpen(session) ? 'open' : ''}`}><i /> {isOpen(session) ? 'Session open' : session.ended_at ? 'Ended by teacher' : 'Session closed'}</span><h3>{session.title}</h3><p>Closes {new Date(session.expires_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {session.present_count} present</p></div><span className="attendance-session-date">{new Date(session.starts_at).toLocaleDateString()}</span></div>
      {canManage ? <>{isOpen(session) && session.current_code && <div className="attendance-code-display"><span>SCAN TO CHECK IN</span><AttendanceQr classId={classId} sessionId={session.id} code={session.current_code} /><span className="attendance-code-backup-label">Or enter the rotating code</span><strong aria-label={`Current code ${session.current_code}`}>{session.current_code}</strong><small><RefreshCw size={12} /> Refreshes in {secondsToCodeRefresh}s</small></div>}<div className="attendance-roster">{session.attendees.length ? session.attendees.map(student => <div className="attendance-roster-row" key={student.student_id}><span className="attendance-person-icon"><UserRound size={14} /></span><div><strong>{[student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ')}</strong><small>{student.student_number ? `ID ${student.student_number}` : 'Student'}</small></div><time>{new Date(student.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></div>) : <p className="attendance-no-records">No students have checked in yet.</p>}</div>{isOpen(session) && <Button variant="outline" size="sm" disabled={busy} onClick={() => void endSession(session)}><LockKeyhole size={14} /> End session</Button>}</> : session.my_checked_in_at ? <div className="attendance-checked-in"><CheckCircle2 size={18} /><span><strong>You are checked in</strong><small>{new Date(session.my_checked_in_at).toLocaleString()}</small></span></div> : isOpen(session) ? <form className="attendance-checkin" onSubmit={event => void checkIn(event, session)}><label>6-digit code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} minLength={6} required placeholder="000000" aria-label="6-digit attendance code" /></label><Button disabled={busy}>Check in</Button></form> : <p className="attendance-closed-note">This session is closed. Ask your teacher if you were unable to check in.</p>}
    </article>)}</div>}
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
