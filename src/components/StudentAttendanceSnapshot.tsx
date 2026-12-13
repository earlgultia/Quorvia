import { useEffect, useState } from 'react'
import { ArrowRight, CalendarCheck2, RefreshCw } from 'lucide-react'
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
  const [hasSnapshot, setHasSnapshot] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryVersion, setRetryVersion] = useState(0)

  useEffect(() => {
    const client = supabase
    if (!client) { setLoading(false); setError('School workspace is not connected.'); return }
    let active = true
    let retryTimer: number | undefined
    let retryAttempt = 0
    let refreshing = false
    let queuedRefresh = false
    const load = async () => {
      const { data, error: requestError } = await client.rpc('get_student_attendance_summary')
      if (!active) return
      if (requestError) throw requestError
      setSummary((data?.[0] ?? null) as AttendanceSummary | null)
      setHasSnapshot(true)
      setError('')
      retryAttempt = 0
      window.clearTimeout(retryTimer)
      setLoading(false)
    }
    const refresh = () => {
      if (refreshing) { queuedRefresh = true; return }
      refreshing = true
      void load().catch(requestError => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : 'Could not load attendance updates.')
          setLoading(false)
          window.clearTimeout(retryTimer)
          retryTimer = window.setTimeout(refresh, Math.min(30_000, 2_000 * (2 ** retryAttempt++)))
        }
      }).finally(() => {
        refreshing = false
        if (queuedRefresh && active) { queuedRefresh = false; refresh() }
      })
    }
    const channel = client.channel(`student-attendance-snapshot-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${userId}` }, payload => {
        if ((payload.new as { event_key?: string }).event_key?.startsWith('attendance-result:')) refresh()
      })
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh() })
    window.addEventListener('focus', refresh)
    refresh()
    return () => { active = false; window.clearTimeout(retryTimer); window.removeEventListener('focus', refresh); void client.removeChannel(channel) }
  }, [userId, retryVersion])

  const sessions = Number(summary?.completed_sessions ?? 0)
  const rate = summary?.attendance_rate === null || summary?.attendance_rate === undefined ? null : Number(summary.attendance_rate)

  return <section className="student-attendance-snapshot"><header><span className="student-attendance-snapshot-icon"><CalendarCheck2 size={17} /></span><div><span className="section-kicker">ATTENDANCE</span><h2>My attendance</h2><p>{loading && !hasSnapshot ? 'Loading your attendance overview…' : error && !hasSnapshot ? 'Your attendance overview is unavailable.' : sessions ? `${sessions} completed sessions across ${summary?.classes_with_sessions ?? 0} classes` : 'No completed class sessions yet'}</p></div><Link to="/classes" aria-label="Open my classes"><ArrowRight size={16} /></Link></header>
    {error && hasSnapshot && <div className="student-attendance-snapshot-error" role="status"><span>Couldn’t refresh your attendance. Showing the last loaded summary.</span><button type="button" onClick={() => setRetryVersion(version => version + 1)}><RefreshCw size={13} /> Retry</button></div>}
    {loading && !hasSnapshot ? <div className="student-attendance-snapshot-loading"><span className="loading-mark" /></div>
      : error && !hasSnapshot ? <div className="student-attendance-snapshot-error"><span>{error.includes('get_student_attendance_summary') ? 'Apply SQL step 31 from the supabase folder to enable this summary.' : 'Could not load attendance. Check your connection and try again.'}</span><button type="button" onClick={() => setRetryVersion(version => version + 1)}><RefreshCw size={13} /> Retry</button></div>
        : sessions === 0 ? <div className="student-attendance-snapshot-empty"><span>Your attendance summary will update after your teachers complete attendance sessions.</span><Link to="/classes">View classes <ArrowRight size={13} /></Link></div>
          : <><div className="student-attendance-snapshot-main"><strong>{rate === null ? '—' : `${rate.toFixed(1)}%`}</strong><span>attendance rate</span><div className="student-attendance-snapshot-track"><i style={{ width: `${rate ?? 0}%` }} /></div></div><div className="student-attendance-snapshot-counts"><span><i className="snapshot-present-dot" />Present <b>{summary?.present_count ?? 0}</b></span><span><i className="snapshot-absent-dot" />Absent <b>{summary?.absent_count ?? 0}</b></span>{summary?.latest_session_at && <small>Last session {new Date(summary.latest_session_at).toLocaleDateString()}</small>}</div></>}
  </section>
}
