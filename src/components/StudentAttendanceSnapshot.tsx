import { useEffect, useState } from 'react'
import { ArrowRight, CalendarCheck2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

type AttendanceSummary = {
  classes_with_sessions: number
  completed_sessions: number
  present_count: number
  absent_count: number
  attendance_rate: number | null
  latest_session_at: string | null
}

export function StudentAttendanceSnapshot({ userId }: { userId: string }) {
  const [summary, setSummary] = useState<AttendanceSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) { setLoading(false); setError('School workspace is not connected.'); return }
    let active = true
    supabase.rpc('get_student_attendance_summary').then(({ data, error: requestError }) => {
      if (!active) return
      if (requestError) setError(requestError.message)
      else setSummary((data?.[0] ?? null) as AttendanceSummary | null)
      setLoading(false)
    })
    return () => { active = false }
  }, [userId])

  const sessions = Number(summary?.completed_sessions ?? 0)
  const rate = summary?.attendance_rate === null || summary?.attendance_rate === undefined ? null : Number(summary.attendance_rate)

  return <section className="student-attendance-snapshot"><header><span className="student-attendance-snapshot-icon"><CalendarCheck2 size={17} /></span><div><span className="section-kicker">ATTENDANCE</span><h2>My attendance</h2><p>{loading ? 'Loading your attendance overview…' : error ? 'Your attendance overview is unavailable.' : sessions ? `${sessions} completed sessions across ${summary?.classes_with_sessions ?? 0} classes` : 'No completed class sessions yet'}</p></div><Link to="/classes" aria-label="Open my classes"><ArrowRight size={16} /></Link></header>
    {loading ? <div className="student-attendance-snapshot-loading"><span className="loading-mark" /></div>
      : error ? <div className="student-attendance-snapshot-error">{error.includes('get_student_attendance_summary') ? 'Apply SQL step 31 from the supabase folder to enable this summary.' : 'Please try again later.'}</div>
        : sessions === 0 ? <div className="student-attendance-snapshot-empty"><span>Your attendance summary will update after your teachers complete attendance sessions.</span><Link to="/classes">View classes <ArrowRight size={13} /></Link></div>
          : <><div className="student-attendance-snapshot-main"><strong>{rate === null ? '—' : `${rate.toFixed(1)}%`}</strong><span>attendance rate</span><div className="student-attendance-snapshot-track"><i style={{ width: `${rate ?? 0}%` }} /></div></div><div className="student-attendance-snapshot-counts"><span><i className="snapshot-present-dot" />Present <b>{summary?.present_count ?? 0}</b></span><span><i className="snapshot-absent-dot" />Absent <b>{summary?.absent_count ?? 0}</b></span>{summary?.latest_session_at && <small>Last session {new Date(summary.latest_session_at).toLocaleDateString()}</small>}</div></>}
  </section>
}
