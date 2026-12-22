import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { BookMarked, CheckCircle2, Download, GraduationCap, RefreshCw, Save, Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'

type GradeRow = {
  student_id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null
  assignment_percentage: number | null; assessment_percentage: number | null; overall_percentage: number | null
  grade_label: string | null; is_passing: boolean | null; graded_assignments: number; possible_assignments: number
  pending_assignments: number; graded_assessments: number; possible_assessments: number; pending_assessments: number
  published_percentage: number | null; published_grade_label: string | null; student_published_at: string | null
}
type GradebookData = { assignment_weight: number; assessment_weight: number; published_at: string | null; students: GradeRow[] }
type PublishedGrade = { assignment_percentage: number | null; assessment_percentage: number | null; overall_percentage: number; grade_label: string; is_passing: boolean; published_at: string }

const percentage = (value: number | null | undefined) => value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`

export function GradebookPanel({ classId, canManage }: { classId: string; canManage: boolean }) {
  const location = useLocation()
  const search = new URLSearchParams(location.search)
  const notificationFocus = search.get('focus')
  const notificationPublished = search.get('published')
  const notificationKey = notificationFocus === 'grade-published' ? `${notificationFocus}:${notificationPublished ?? ''}` : null
  const lastNotificationKey = useRef(notificationKey)
  const [data, setData] = useState<GradebookData | null>(null)
  const [studentGrade, setStudentGrade] = useState<PublishedGrade | null>(null)
  const [assignmentWeight, setAssignmentWeight] = useState('50')
  const [assessmentWeight, setAssessmentWeight] = useState('50')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [snapshotClassId, setSnapshotClassId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false)
  const loadSequence = useRef(0)
  const publishDialogRef = useRef<HTMLElement | null>(null)
  const publishCancelRef = useRef<HTMLButtonElement | null>(null)

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    if (!supabase) { setLoading(false); setRefreshing(false); setError('Quorvia is not connected to the school workspace.'); return }
    setError('')
    setRefreshing(true)
    try {
      const gradeRequest = canManage
        ? supabase.rpc('get_class_gradebook', { target_class: classId, target_period: null })
        : supabase.rpc('get_student_published_grade', { target_class: classId, target_period: null })
      const { data: result, error: loadError } = await gradeRequest
      if (!isLatest()) return
      if (loadError) setError(loadError.code === '42501'
        ? 'You no longer have access to this gradebook. Refresh the class or contact its teacher.'
        : 'Could not load gradebook data. Check your connection and refresh the page.')
      else if (canManage) {
        const next = result as GradebookData
        setData(next); setAssignmentWeight(String(next.assignment_weight)); setAssessmentWeight(String(next.assessment_weight)); setError(''); setSnapshotClassId(classId)
      } else { setStudentGrade((result ?? null) as PublishedGrade | null); setError(''); setSnapshotClassId(classId) }
    } catch {
      if (isLatest()) setError('Could not load gradebook data. Check your connection and refresh the page.')
    } finally {
      if (isLatest()) { setLoading(false); setRefreshing(false) }
    }
  }, [canManage, classId])

  useEffect(() => {
    void load()
    return () => { loadSequence.current += 1 }
  }, [load])
  useEffect(() => {
    if (notificationKey === lastNotificationKey.current) return
    lastNotificationKey.current = notificationKey
    if (notificationKey) void load()
  }, [load, notificationKey])
  useEffect(() => {
    if (!canManage || !supabase) return
    const client = supabase
    let alive = true
    let refreshTimer: number | undefined
    let assignmentIds = new Set<string>()
    let quizIds = new Set<string>()
    let channel: ReturnType<typeof client.channel> | null = null
    const refreshIfRelevant = (table: 'assignment_submissions' | 'quiz_attempts') => (payload: { new: Record<string, unknown> }) => {
      const row = payload.new
      const related = table === 'assignment_submissions'
        ? assignmentIds.has(String(row.assignment_id ?? ''))
        : quizIds.has(String(row.quiz_id ?? ''))
      if (!related) return
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => { void load() }, 220)
    }
    const subscribe = async () => {
      const [assignments, quizzes] = await Promise.all([
        client.from('assignments').select('id').eq('class_id', classId),
        client.from('quizzes').select('id').eq('class_id', classId),
      ])
      if (!alive) return
      if (assignments.error || quizzes.error) return
      assignmentIds = new Set((assignments.data ?? []).map(row => row.id))
      quizIds = new Set((quizzes.data ?? []).map(row => row.id))
      channel = client.channel(`gradebook-results-${classId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'assignment_submissions' }, refreshIfRelevant('assignment_submissions'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_attempts' }, refreshIfRelevant('quiz_attempts'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'class_published_grades', filter: `class_id=eq.${classId}` }, payload => {
          const row = payload.new as Record<string, unknown>
          if (String(row.class_id ?? '') !== classId) return
          window.clearTimeout(refreshTimer)
          refreshTimer = window.setTimeout(() => { void load() }, 220)
        })
        .subscribe()
    }
    void subscribe()
    return () => {
      alive = false
      window.clearTimeout(refreshTimer)
      if (channel) void client.removeChannel(channel)
    }
  }, [canManage, classId, load])
  useEffect(() => {
    if (canManage || !supabase) return
    const client = supabase
    let alive = true
    let refreshTimer: number | undefined
    let channel: ReturnType<typeof client.channel> | null = null
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => void load(), 250)
    }
    const subscribe = async () => {
      const { data: { user } } = await client.auth.getUser()
      if (!alive || !user) return
      channel = client.channel(`student-published-grade-${classId}-${user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'class_published_grades', filter: `student_id=eq.${user.id}` }, payload => {
          const row = payload.new as Record<string, unknown>
          if (String(row.class_id ?? '') === classId) refresh()
        })
        .subscribe()
    }
    void subscribe()
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      alive = false
      window.clearTimeout(refreshTimer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
      if (channel) void client.removeChannel(channel)
    }
  }, [canManage, classId, load])
  useEffect(() => {
    if (!confirmPublishOpen) return
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = publishDialogRef.current
    publishCancelRef.current?.focus()
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setConfirmPublishOpen(false); return }
      if (event.key !== 'Tab' || !dialog) return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      if (!focusable.length) { event.preventDefault(); return }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previouslyFocused?.isConnected) previouslyFocused.focus()
    }
  }, [confirmPublishOpen])

  const saveWeights = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const assignments = Number(assignmentWeight)
    const assessments = Number(assessmentWeight)
    if (!Number.isFinite(assignments) || !Number.isFinite(assessments) || assignments < 0 || assessments < 0 || !weightsValid) {
      setError('Assignment and assessment weights must add up to 100%.'); return
    }
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: saveError } = await supabase.rpc('save_class_gradebook_weights', {
        target_class: classId, assignments_weight: assignments, assessments_weight: assessments,
      })
      if (saveError) setError(saveError.code === '42501'
        ? 'Only the assigned teacher can change these grade weights.'
        : 'Grade weights could not be saved. Check your connection and try again.')
      else { setNotice('Grade weights saved.'); await load() }
    } catch {
      setError('Grade weights could not be saved. Your entered values are still here; check your connection and retry.')
    } finally { setBusy(false) }
  }

  const publishGrades = async () => {
    if (!supabase) return
    setConfirmPublishOpen(false)
    setBusy(true); setError(''); setNotice('')
    try {
      const { data: result, error: publishError } = await supabase.rpc('publish_class_gradebook', { target_class: classId, target_period: null })
      if (publishError) setError(publishError.code === 'PGRST202' || publishError.code === '42883'
        ? 'Grade publishing is not set up yet. Apply Supabase SQL steps 21 and 22, then retry.'
        : publishError.code === '42501'
          ? 'Only the assigned teacher can publish these class grades.'
          : publishError.code === '23514'
            ? 'There are no completed, graded items to publish yet. Return pending work or wait for completed assessments.'
            : 'Grades could not be published. Check your connection and try again.')
      else {
        const published = result as { student_count?: number }
        setNotice(`Grades computed and published for ${published.student_count ?? 0} students.`)
        await load()
      }
    } catch {
      setError('Grades could not be computed and published. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const exportDraft = () => {
    if (!data) return
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const rows: unknown[][] = [['Student ID', 'Student name', 'Assignments', 'Assignments graded', 'Assignments pending', 'Quizzes and exams', 'Assessments completed', 'Assessments pending', 'Current overall', 'Current grade', 'Current result', 'Published overall', 'Published grade', 'Student snapshot updated'],
      ...data.students.map(student => [student.student_number ?? '', [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' '),
        percentage(student.assignment_percentage), `${student.graded_assignments}/${student.possible_assignments}`, student.pending_assignments,
        percentage(student.assessment_percentage), `${student.graded_assessments}/${student.possible_assessments}`, student.pending_assessments,
        percentage(student.overall_percentage), student.grade_label ?? '', student.is_passing === null ? 'Not graded' : student.is_passing ? 'Passing' : 'Not passing',
        percentage(student.published_percentage), student.published_grade_label ?? 'Not published', student.student_published_at ? new Date(student.student_published_at).toLocaleString() : 'Not published'])]
    const blob = new Blob([`\uFEFF${rows.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a'); link.href = url; link.download = `quorvia-gradebook-${classId.slice(0, 8)}.csv`; link.click(); URL.revokeObjectURL(url)
  }

  const hasCurrentSnapshot = snapshotClassId === classId
  const weightTotal = Number(assignmentWeight || 0) + Number(assessmentWeight || 0)
  const weightsValid = assignmentWeight.trim() !== '' && assessmentWeight.trim() !== '' && Number.isFinite(weightTotal) && weightTotal === 100

  return <section className="gradebook-panel">
    <div className="classwork-header"><div><div className="eyebrow eyebrow-dark">CLASS GRADEBOOK</div><h2>Grades</h2><p>{canManage ? 'Review calculated class grades and publish a snapshot for students.' : 'View your most recently published class grade.'}</p></div><div className="gradebook-header-actions">{canManage && <div className="classwork-count">{data?.students.length ?? 0} students</div>}<Button type="button" size="sm" variant="outline" className="gradebook-refresh-button" disabled={loading || refreshing || busy} onClick={() => void load()}><RefreshCw size={14} className={refreshing ? 'gradebook-refreshing' : ''} />{refreshing ? 'Refreshing' : 'Refresh'}</Button></div></div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {!hasCurrentSnapshot ? error ? <div className="gradebook-empty"><GraduationCap size={20} /><strong>Gradebook unavailable</strong><p>Refresh to retry loading the latest grade information.</p><Button type="button" variant="outline" disabled={refreshing} onClick={() => void load()}><RefreshCw size={14} /> Try again</Button></div> : <div className="empty-state"><div className="loading-mark" /><p>{loading ? 'Loading grades…' : 'Loading gradebook…'}</p></div> : canManage ? <>
      <form className="panel gradebook-settings" onSubmit={saveWeights}><div className="gradebook-settings-heading"><span className="gradebook-icon"><BookMarked size={17} /></span><div><strong>Grade calculation</strong><small>Only returned assignments and completed assessments count. Categories without graded items are excluded from the weighted total. Overdue missing work counts as zero only when the student was enrolled by its deadline; work already closed before enrollment is excluded. Pending grading can change the draft.</small></div></div><label>Assignments (%)<input type="number" min="0" max="100" step="1" required value={assignmentWeight} onChange={event => setAssignmentWeight(event.target.value)} /></label><span className="gradebook-plus">+</span><label>Quizzes and exams (%)<input type="number" min="0" max="100" step="1" required value={assessmentWeight} onChange={event => setAssessmentWeight(event.target.value)} /></label><div className="gradebook-weight-total"><strong className={`gradebook-equals ${weightsValid ? 'is-valid' : 'is-invalid'}`}>{Number.isFinite(weightTotal) ? `${weightTotal}% / 100%` : 'Invalid total'}</strong><small>{weightsValid ? 'Weights balanced' : 'Weights must total 100%'}</small></div><Button variant="outline" disabled={busy || !weightsValid}><Save size={14} /> Save weights</Button></form>
      <div className="gradebook-toolbar"><span>{data?.published_at ? `Last published ${new Date(data.published_at).toLocaleString()}` : 'Grades have not been published yet.'}</span><div className="gradebook-toolbar-actions"><Button size="sm" variant="outline" disabled={busy || !data?.students.some(student => student.overall_percentage !== null)} onClick={exportDraft}><Download size={14} /> Export CSV</Button><Button size="sm" disabled={busy || !data?.students.some(student => student.overall_percentage !== null)} onClick={() => setConfirmPublishOpen(true)}><Send size={14} /> Compute and publish grades</Button></div></div>
      {data && data.students.length > 0 && !data.students.some(student => student.overall_percentage !== null) && <p className="gradebook-publish-guidance">No grades are ready to publish yet. Return graded work or complete assessments first.</p>}
      {!data?.students.length ? <div className="gradebook-empty"><GraduationCap size={20} /><strong>No enrolled students</strong><p>Students enrolled in this class will appear here.</p></div> : <div className="gradebook-table-scroll"><table className="gradebook-table"><thead><tr><th>Student</th><th>Assignments</th><th>Quizzes & exams</th><th>Overall</th><th>Grade</th><th>Published grade</th></tr></thead><tbody>{data.students.map(student => <tr key={student.student_id}><td data-label="Student"><strong>{[student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ')}</strong><small>{student.student_number ? `ID ${student.student_number}` : 'Student ID unavailable'}</small></td><td data-label="Assignments"><strong>{percentage(student.assignment_percentage)}</strong><small>{student.graded_assignments}/{student.possible_assignments} graded{student.pending_assignments ? ` · ${student.pending_assignments} awaiting return` : ''}</small></td><td data-label="Quizzes & exams"><strong>{percentage(student.assessment_percentage)}</strong><small>{student.graded_assessments}/{student.possible_assessments} completed{student.pending_assessments ? ` · ${student.pending_assessments} pending` : ''}</small></td><td data-label="Overall"><strong className="gradebook-overall">{percentage(student.overall_percentage)}</strong>{student.pending_assignments + student.pending_assessments > 0 && <small className="gradebook-provisional-label">Provisional · pending items</small>}</td><td data-label="Grade">{student.grade_label ? <span className={`gradebook-grade-pill ${student.is_passing ? 'passing' : 'not-passing'}`}>{student.grade_label}</span> : '—'}</td><td data-label="Published grade">{student.published_percentage !== null ? <span>{percentage(student.published_percentage)} · {student.published_grade_label}</span> : <span className="gradebook-not-published">Draft</span>}</td></tr>)}</tbody></table></div>}
      {confirmPublishOpen && data && <div className="grade-publish-backdrop"><section ref={publishDialogRef} className="grade-publish-dialog" role="alertdialog" aria-modal="true" aria-labelledby="grade-publish-title" aria-describedby="grade-publish-description"><span className="grade-publish-mark"><Send size={19} /></span><h3 id="grade-publish-title">Compute and publish these grades?</h3><p id="grade-publish-description">This calculates the current class results and shares a snapshot with your students. You can publish an updated snapshot whenever you are ready.</p><dl><div><dt>Scope</dt><dd>This class</dd></div><div><dt>Students</dt><dd>{data.students.length}</dd></div><div><dt>Grades ready</dt><dd>{data.students.filter(student => student.overall_percentage !== null).length}</dd></div><div><dt>Items awaiting return or completion</dt><dd>{data.students.reduce((sum, student) => sum + student.pending_assignments + student.pending_assessments, 0)}</dd></div><div><dt>Calculation</dt><dd>{data.assignment_weight}% assignments · {data.assessment_weight}% quizzes &amp; exams</dd></div></dl><div className="grade-publish-actions"><Button ref={publishCancelRef} type="button" variant="outline" disabled={busy} onClick={() => setConfirmPublishOpen(false)}>Review more</Button><Button type="button" disabled={busy} onClick={() => void publishGrades()}><Send size={14} /> {busy ? 'Publishing…' : 'Confirm and publish'}</Button></div></section></div>}
    </> : <>{studentGrade ? <article className="panel student-published-grade"><div className="student-published-grade-icon"><CheckCircle2 size={20} /></div><span className="section-kicker">PUBLISHED GRADE</span><strong className="student-published-grade-value">{percentage(studentGrade.overall_percentage)}</strong><span className={`gradebook-grade-pill ${studentGrade.is_passing ? 'passing' : 'not-passing'}`}>{studentGrade.grade_label} · {studentGrade.is_passing ? 'Passing' : 'Not passing'}</span><div className="student-published-breakdown"><div><span>ASSIGNMENTS</span><strong>{percentage(studentGrade.assignment_percentage)}</strong></div><div><span>QUIZZES & EXAMS</span><strong>{percentage(studentGrade.assessment_percentage)}</strong></div></div><small>Published {new Date(studentGrade.published_at).toLocaleString()}</small></article> : <div className="gradebook-empty"><GraduationCap size={20} /><strong>Your grade has not been published</strong><p>Your teacher will share it here after reviewing the class gradebook.</p></div>}</>}
  </section>
}
