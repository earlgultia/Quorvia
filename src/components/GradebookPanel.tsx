import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { BookMarked, CheckCircle2, Download, GraduationCap, Save, Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'

type GradeRow = {
  student_id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null
  assignment_percentage: number | null; assessment_percentage: number | null; overall_percentage: number | null
  grade_label: string | null; is_passing: boolean | null; graded_assignments: number; possible_assignments: number
  pending_assignments: number; graded_assessments: number; possible_assessments: number; pending_assessments: number
  published_percentage: number | null; published_grade_label: string | null; student_published_at: string | null
}
type GradingPeriod = { period_id: string; name: string; sequence: number; starts_on: string; ends_on: string }
type GradebookData = { assignment_weight: number; assessment_weight: number; published_at: string | null; periods: GradingPeriod[]; students: GradeRow[] }
type PublishedGrade = { assignment_percentage: number | null; assessment_percentage: number | null; overall_percentage: number; grade_label: string; is_passing: boolean; published_at: string }

const percentage = (value: number | null | undefined) => value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`

export function GradebookPanel({ classId, canManage }: { classId: string; canManage: boolean }) {
  const [data, setData] = useState<GradebookData | null>(null)
  const [studentGrade, setStudentGrade] = useState<PublishedGrade | null>(null)
  const [assignmentWeight, setAssignmentWeight] = useState('50')
  const [assessmentWeight, setAssessmentWeight] = useState('50')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [periods, setPeriods] = useState<GradingPeriod[]>([])
  const [selectedPeriod, setSelectedPeriod] = useState('')
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    const periodRequest = supabase.rpc('get_class_grading_periods', { target_class: classId })
    const gradeRequest = canManage
      ? supabase.rpc('get_class_gradebook', { target_class: classId, target_period: selectedPeriod || null })
      : supabase.rpc('get_student_published_grade', { target_class: classId, target_period: selectedPeriod || null })
    const [{ data: periodRows, error: periodError }, { data: result, error: loadError }] = await Promise.all([periodRequest, gradeRequest])
    if (periodError) setError(periodError.message)
    else setPeriods((periodRows ?? []) as GradingPeriod[])
    if (loadError) setError(loadError.message)
    else if (canManage) {
      const next = result as GradebookData
      setData(next); setAssignmentWeight(String(next.assignment_weight)); setAssessmentWeight(String(next.assessment_weight)); setError('')
    } else { setStudentGrade((result ?? null) as PublishedGrade | null); setError('') }
    setLoading(false)
  }, [canManage, classId, selectedPeriod])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!confirmPublishOpen) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) setConfirmPublishOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [confirmPublishOpen, busy])

  const saveWeights = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const assignments = Number(assignmentWeight)
    const assessments = Number(assessmentWeight)
    if (!Number.isFinite(assignments) || !Number.isFinite(assessments) || assignments < 0 || assessments < 0 || assignments + assessments !== 100) {
      setError('Assignment and assessment weights must add up to 100%.'); return
    }
    setBusy(true); setError(''); setNotice('')
    const { error: saveError } = await supabase.rpc('save_class_gradebook_weights', {
      target_class: classId, assignments_weight: assignments, assessments_weight: assessments,
    })
    setBusy(false)
    if (saveError) setError(saveError.message); else { setNotice('Grade weights saved.'); await load() }
  }

  const publishGrades = async () => {
    if (!supabase) return
    setConfirmPublishOpen(false)
    setBusy(true); setError(''); setNotice('')
    const { data: result, error: publishError } = await supabase.rpc('publish_class_gradebook', { target_class: classId, target_period: selectedPeriod || null })
    setBusy(false)
    if (publishError) setError(publishError.message)
    else {
      const published = result as { student_count?: number }
      setNotice(`Grades published for ${published.student_count ?? 0} students${selectedPeriod ? ` in ${periods.find(period => period.period_id === selectedPeriod)?.name ?? 'this grading period'}` : ''}.`)
      await load()
    }
  }

  const exportDraft = () => {
    if (!data) return
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const rows = [['Student ID', 'Student name', 'Assignments', 'Quizzes and exams', 'Overall', 'Grade', 'Passing'],
      ...data.students.map(student => [student.student_number ?? '', [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' '),
        percentage(student.assignment_percentage), percentage(student.assessment_percentage), percentage(student.overall_percentage),
        student.grade_label ?? '', student.is_passing === null ? 'Not graded' : student.is_passing ? 'Passing' : 'Not passing'])]
    const blob = new Blob([`\uFEFF${rows.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const periodSlug = periods.find(period => period.period_id === selectedPeriod)?.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const link = document.createElement('a'); link.href = url; link.download = `quorvia-gradebook-${classId.slice(0, 8)}${selectedPeriod ? `-${periodSlug}` : '-all-periods'}.csv`; link.click(); URL.revokeObjectURL(url)
  }

  return <section className="gradebook-panel">
    <div className="classwork-header"><div><div className="eyebrow eyebrow-dark">CLASS GRADEBOOK</div><h2>Grades</h2><p>{canManage ? 'Review calculated class grades and publish a snapshot for students.' : 'View your most recently published class grade.'}</p></div>{canManage && <div className="classwork-count">{data?.students.length ?? 0} students</div>}</div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading grades…</p></div> : canManage ? <>
      <form className="panel gradebook-settings" onSubmit={saveWeights}><div className="gradebook-settings-heading"><span className="gradebook-icon"><BookMarked size={17} /></span><div><strong>Grade calculation</strong><small>Only returned assignments and completed assessments count. Overdue missing work counts as zero; pending grading can change the draft.</small></div></div><label>Assignments (%)<input type="number" min="0" max="100" step="1" value={assignmentWeight} onChange={event => setAssignmentWeight(event.target.value)} /></label><span className="gradebook-plus">+</span><label>Quizzes and exams (%)<input type="number" min="0" max="100" step="1" value={assessmentWeight} onChange={event => setAssessmentWeight(event.target.value)} /></label><strong className="gradebook-equals">= 100%</strong><Button variant="outline" disabled={busy}><Save size={14} /> Save weights</Button></form>
      <div className="gradebook-toolbar"><label>Grading period<select value={selectedPeriod} onChange={event => setSelectedPeriod(event.target.value)}><option value="">All periods</option>{periods.map(period => <option key={period.period_id} value={period.period_id}>{period.sequence}. {period.name}</option>)}</select></label><span>{data?.published_at ? `Last published ${new Date(data.published_at).toLocaleString()}` : 'Grades have not been published yet.'}</span><div><Button size="sm" variant="outline" disabled={busy || !data?.students.some(student => student.overall_percentage !== null)} onClick={exportDraft}><Download size={14} /> Export CSV</Button><Button size="sm" disabled={busy || !data?.students.length} onClick={() => setConfirmPublishOpen(true)}><Send size={14} /> Publish grades</Button></div></div>
      {!data?.students.length ? <div className="gradebook-empty"><GraduationCap size={20} /><strong>No enrolled students</strong><p>Students enrolled in this class will appear here.</p></div> : <div className="gradebook-table-scroll"><table className="gradebook-table"><thead><tr><th>Student</th><th>Assignments</th><th>Quizzes & exams</th><th>Overall</th><th>Grade</th><th>Published grade</th></tr></thead><tbody>{data.students.map(student => <tr key={student.student_id}><td><strong>{[student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ')}</strong><small>{student.student_number ? `ID ${student.student_number}` : 'Student ID unavailable'}</small></td><td><strong>{percentage(student.assignment_percentage)}</strong><small>{student.graded_assignments}/{student.possible_assignments} graded{student.pending_assignments ? ` · ${student.pending_assignments} awaiting return` : ''}</small></td><td><strong>{percentage(student.assessment_percentage)}</strong><small>{student.graded_assessments}/{student.possible_assessments} completed{student.pending_assessments ? ` · ${student.pending_assessments} pending` : ''}</small></td><td><strong className="gradebook-overall">{percentage(student.overall_percentage)}</strong>{student.pending_assignments + student.pending_assessments > 0 && <small className="gradebook-provisional-label">Provisional · pending items</small>}</td><td>{student.grade_label ? <span className={`gradebook-grade-pill ${student.is_passing ? 'passing' : 'not-passing'}`}>{student.grade_label}</span> : '—'}</td><td>{student.published_percentage !== null ? <span>{percentage(student.published_percentage)} · {student.published_grade_label}</span> : <span className="gradebook-not-published">Draft</span>}</td></tr>)}</tbody></table></div>}
      {confirmPublishOpen && data && <div className="grade-publish-backdrop"><section className="grade-publish-dialog" role="alertdialog" aria-modal="true" aria-labelledby="grade-publish-title"><span className="grade-publish-mark"><Send size={19} /></span><h3 id="grade-publish-title">Publish these grades?</h3><p>This releases the current calculated snapshot for students to view in this class.</p><dl><div><dt>Scope</dt><dd>{selectedPeriod ? periods.find(period => period.period_id === selectedPeriod)?.name ?? 'Selected grading period' : 'All grading periods'}</dd></div><div><dt>Students</dt><dd>{data.students.length}</dd></div><div><dt>Grades ready</dt><dd>{data.students.filter(student => student.overall_percentage !== null).length}</dd></div><div><dt>Items awaiting return or completion</dt><dd>{data.students.reduce((sum, student) => sum + student.pending_assignments + student.pending_assessments, 0)}</dd></div><div><dt>Calculation</dt><dd>{data.assignment_weight}% assignments · {data.assessment_weight}% quizzes &amp; exams</dd></div></dl><div className="grade-publish-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmPublishOpen(false)}>Review more</Button><Button type="button" disabled={busy} onClick={() => void publishGrades()}><Send size={14} /> {busy ? 'Publishing…' : 'Confirm publish'}</Button></div></section></div>}
    </> : <><label className="student-grade-period">Grading period<select value={selectedPeriod} onChange={event => setSelectedPeriod(event.target.value)}><option value="">All periods</option>{periods.map(period => <option key={period.period_id} value={period.period_id}>{period.sequence}. {period.name}</option>)}</select></label>{studentGrade ? <article className="panel student-published-grade"><div className="student-published-grade-icon"><CheckCircle2 size={20} /></div><span className="section-kicker">PUBLISHED GRADE</span><strong className="student-published-grade-value">{percentage(studentGrade.overall_percentage)}</strong><span className={`gradebook-grade-pill ${studentGrade.is_passing ? 'passing' : 'not-passing'}`}>{studentGrade.grade_label} · {studentGrade.is_passing ? 'Passing' : 'Not passing'}</span><div className="student-published-breakdown"><div><span>ASSIGNMENTS</span><strong>{percentage(studentGrade.assignment_percentage)}</strong></div><div><span>QUIZZES & EXAMS</span><strong>{percentage(studentGrade.assessment_percentage)}</strong></div></div><small>Published {new Date(studentGrade.published_at).toLocaleString()}</small></article> : <div className="gradebook-empty"><GraduationCap size={20} /><strong>Your grade has not been published</strong><p>Your teacher will share it here after reviewing the class gradebook.</p></div>}</>}
  </section>
}
