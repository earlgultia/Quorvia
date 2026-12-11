import { useEffect, useState } from 'react'
import { CalendarRange, UsersRound } from 'lucide-react'
import { supabase } from '../lib/supabase'

type PeriodSummary = {
  grading_period_id: string
  grading_period_name: string
  grading_period_sequence: number
  semester_name: string
  academic_year_name: string
  starts_on: string
  ends_on: string
  classes_with_sessions?: number
  completed_sessions: number
  present_count: number
  absent_count: number
  attendance_rate: number | null
}

function dateRange(start: string, end: string) {
  const format = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  return `${format(start)} – ${format(end)}`
}

export function AttendancePeriodSummary({ classId, schoolWide = false }: { classId?: string; schoolWide?: boolean }) {
  const [periods, setPeriods] = useState<PeriodSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!schoolWide && !classId) { setPeriods([]); return }
    const client = supabase
    if (!client) { setError('Quorvia is not connected to the school workspace.'); return }
    let active = true
    setLoading(true)
    setError('')
    const request = schoolWide
      ? client.rpc('get_school_attendance_period_summary')
      : client.rpc('get_class_attendance_period_summary', { target_class: classId })
    const load = async () => {
      try {
        const { data, error: requestError } = await request
        if (!active) return
        if (requestError) { setError(requestError.message); setPeriods([]) }
        else setPeriods((data ?? []) as PeriodSummary[])
      } catch (cause) {
        if (active) {
          setPeriods([])
          setError(cause instanceof Error ? cause.message : 'Could not load attendance period summaries.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [classId, schoolWide])

  return <section className="attendance-period-panel">
    <header className="attendance-period-heading"><span className="attendance-period-icon"><CalendarRange size={17} /></span><div><span className="section-kicker">ACADEMIC PERIODS</span><h2>{schoolWide ? 'School attendance by period' : 'Attendance by grading period'}</h2><p>{schoolWide ? 'Completed sessions grouped by the school grading calendar.' : 'Completed sessions grouped by this class grading calendar.'}</p></div></header>
    {error ? <div className="attendance-period-empty attendance-period-error">Couldn’t load period summaries. {error.includes('get_') ? 'Apply SQL step 27 from the supabase folder to enable this report.' : error}</div>
      : loading ? <div className="attendance-period-loading"><span className="loading-mark" />Loading grading periods…</div>
        : periods.length ? <div className="attendance-period-list">{periods.map(period => <article className="attendance-period-card" key={period.grading_period_id}>
          <div className="attendance-period-card-title"><strong>{period.grading_period_sequence}. {period.grading_period_name}</strong><span>{period.semester_name} · {period.academic_year_name}</span><small>{dateRange(period.starts_on, period.ends_on)}</small></div>
          <div className="attendance-period-metric"><span>{schoolWide ? 'SESSIONS · CLASSES' : 'SESSIONS'}</span><strong>{period.completed_sessions}{schoolWide && <small>· {period.classes_with_sessions ?? 0} cls</small>}</strong></div>
          <div className="attendance-period-metric"><span>PRESENT / ABSENT</span><strong><i className="period-present">{period.present_count}</i><b>/</b><i className="period-absent">{period.absent_count}</i></strong></div>
          <div className="attendance-period-rate"><span>ATTENDANCE</span><strong>{period.attendance_rate === null ? '—' : `${Number(period.attendance_rate).toFixed(1)}%`}</strong><div><i style={{ width: `${period.attendance_rate ?? 0}%` }} /></div></div>
        </article>)}</div>
          : <div className="attendance-period-empty"><UsersRound size={17} /><span>No grading periods are configured for this attendance report.</span></div>}
  </section>
}
