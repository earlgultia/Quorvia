import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ClipboardList, Download, FileBarChart2, Printer, RefreshCw, RotateCcw, UsersRound, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'

type ClassRow = { id: string; name: string; section: string | null; subject_id: string | null; subject_name: string | null }
type AttendanceRow = { session_id: string; session_title: string; session_started_at: string; student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; attendance_status: 'present' | 'absent'; checked_in_at: string | null }
type PublishedGradeRow = { student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; published_percentage: number | null; published_grade_label: string | null; is_passing: boolean | null; student_published_at: string | null }
type AssignmentReport = { id: string; title: string; due_at: string; max_points: number; archived_at: string | null; expected: number; submitted: number; returned: number; pending: number; missing: number; not_due: number; joined_after_due: number; late: number }
type ReportAssignment = { id: string; title: string; due_at: string; max_points: number; archived_at: string | null }
type ReportEnrollment = { student_id: string; enrolled_at: string | null; requested_at: string | null }
type ReportSubmission = { assignment_id: string; student_id: string; status: 'submitted' | 'returned'; is_late: boolean }
type AssessmentStudentReport = { student_id: string; student_number: string | null; first_name: string; middle_name: string | null; last_name: string; enrolled_after_close: boolean; attempt_count: number; latest_status: 'in_progress' | 'needs_grading' | 'submitted' | 'expired' | null; started_at: string | null; submitted_at: string | null; score: number | null; max_score: number | null; proctor_flag_count: number; locked: boolean }
type AssessmentReport = { id: string; title: string; activity_type: 'quiz' | 'exam'; opens_at: string; closes_at: string; archived_at: string | null; expected: number; started: number; submitted: number; expired: number; in_progress: number; needs_grading: number; not_started: number; joined_after_close: number; locked: number; average_percentage: number | null; students: AssessmentStudentReport[] }
type ReportAssessment = { id: string; title: string; activity_type: 'quiz' | 'exam'; opens_at: string; closes_at: string; archived_at: string | null }
type ReportAttempt = { id: string; quiz_id: string; student_id: string; attempt_number: number; status: 'in_progress' | 'needs_grading' | 'submitted' | 'expired'; started_at: string; submitted_at: string | null; score: number | null; max_score: number; proctor_flag_count?: number; proctor_locked_at?: string | null }
type ReportProfile = { id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null }
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const reportPageSize = 1000
async function fetchAllReportRows<T>(loadPage: (from: number, through: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = []
  for (let from = 0; ; from += reportPageSize) {
    const { data, error } = await loadPage(from, from + reportPageSize - 1)
    if (error) throw new Error(error.message)
    const page = data ?? []
    rows.push(...page)
    if (page.length < reportPageSize) return rows
  }
}

export function TeacherReportsPage({ userId }: { userId: string }) {
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [classId, setClassId] = useState('')
  const [reportView, setReportView] = useState<'attendance' | 'grades' | 'assignments' | 'assessments'>('attendance')
  const [attendanceStatus, setAttendanceStatus] = useState<'all' | 'present' | 'absent'>('all')
  const [studentSearch, setStudentSearch] = useState('')
  const [gradeStatus, setGradeStatus] = useState<'all' | 'passing' | 'not-passing' | 'unavailable'>('all')
  const [gradeStudentSearch, setGradeStudentSearch] = useState('')
  const [assignmentSearch, setAssignmentSearch] = useState('')
  const [assignmentStatus, setAssignmentStatus] = useState<'all' | 'to-grade' | 'returned' | 'missing' | 'not-due' | 'complete'>('all')
  const [assessmentSearch, setAssessmentSearch] = useState('')
  const [assessmentStatus, setAssessmentStatus] = useState<'all' | 'quiz' | 'exam' | 'scheduled' | 'open' | 'closed' | 'in-progress' | 'to-grade' | 'missed' | 'locked'>('all')
  const [selectedAssessmentId, setSelectedAssessmentId] = useState('')
  const [defaultDateRange] = useState(() => {
    const today = new Date()
    const start = new Date(today); start.setDate(start.getDate() - 30)
    return { from: localDate(start), through: localDate(today) }
  })
  const [fromDate, setFromDate] = useState(defaultDateRange.from)
  const [throughDate, setThroughDate] = useState(defaultDateRange.through)
  const [rows, setRows] = useState<AttendanceRow[]>([])
  const [gradeRows, setGradeRows] = useState<PublishedGradeRow[]>([])
  const [assignmentRows, setAssignmentRows] = useState<AssignmentReport[]>([])
  const [assessmentRows, setAssessmentRows] = useState<AssessmentReport[]>([])
  const [loadingClasses, setLoadingClasses] = useState(true)
  const [loadingRows, setLoadingRows] = useState(false)
  const [loadingGrades, setLoadingGrades] = useState(false)
  const [loadingAssignments, setLoadingAssignments] = useState(false)
  const [loadingAssessments, setLoadingAssessments] = useState(false)
  const [error, setError] = useState('')
  const [classesError, setClassesError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [attendanceDetailsOpen, setAttendanceDetailsOpen] = useState(false)
  const attendanceDialogRef = useRef<HTMLElement>(null)
  const attendanceDialogCloseRef = useRef<HTMLButtonElement>(null)
  const attendanceScope = useRef('')
  const gradesScope = useRef('')
  const assignmentsScope = useRef('')
  const assessmentsScope = useRef('')
  const assessmentDialogRef = useRef<HTMLElement>(null)
  const assessmentDialogCloseRef = useRef<HTMLButtonElement>(null)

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
    if (!selectedAssessmentId || reportView !== 'assessments') return
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = assessmentDialogRef.current
    assessmentDialogCloseRef.current?.focus()
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setSelectedAssessmentId(''); return }
      if (event.key !== 'Tab' || !dialog) return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      if (!focusable.length) { event.preventDefault(); return }
      const first = focusable[0], last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previouslyFocused?.isConnected) previouslyFocused.focus()
    }
  }, [reportView, selectedAssessmentId])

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

  useEffect(() => {
    const client = supabase
    const scope = classId && reportView === 'assignments' ? classId : ''
    const scopeChanged = assignmentsScope.current !== scope
    if (scopeChanged) { assignmentsScope.current = scope; setAssignmentRows([]) }
    if (!client || !scope) { setLoadingAssignments(false); return }
    let active = true
    let pending = false
    let refreshQueued = false
    let assignmentIds = new Set<string>()
    const load = async (showLoading: boolean) => {
      if (pending) { refreshQueued = true; return }
      pending = true
      if (showLoading) { if (scopeChanged) setLoadingAssignments(true); setError('') }
      try {
        const [assignmentData, enrollments] = await Promise.all([
          fetchAllReportRows<ReportAssignment>((from, through) => client.from('assignments').select('id,title,due_at,max_points,archived_at').eq('class_id', classId).not('published_at', 'is', null).order('due_at', { ascending: false }).order('id').range(from, through)),
          fetchAllReportRows<ReportEnrollment>((from, through) => client.from('class_enrollments').select('student_id,enrolled_at,requested_at').eq('class_id', classId).eq('status', 'enrolled').order('student_id').range(from, through)),
        ])
        assignmentIds = new Set(assignmentData.map(item => item.id))
        const submissions: ReportSubmission[] = []
        const assignmentIdList = [...assignmentIds]
        for (let index = 0; index < assignmentIdList.length; index += 100) {
          const ids = assignmentIdList.slice(index, index + 100)
          submissions.push(...await fetchAllReportRows<ReportSubmission>((from, through) => client.from('assignment_submissions').select('assignment_id,student_id,status,is_late').in('assignment_id', ids).order('id').range(from, through)))
        }
        const now = Date.now()
        const nextRows = assignmentData.map(assignment => {
          const deadline = Date.parse(assignment.due_at)
          const expectedIds = new Set(enrollments.filter(enrollment => {
            const joinedAt = Date.parse(enrollment.enrolled_at ?? enrollment.requested_at ?? '')
            return !Number.isFinite(joinedAt) || !Number.isFinite(deadline) || joinedAt <= deadline
          }).map(enrollment => enrollment.student_id))
          const relevant = submissions.filter(submission => submission.assignment_id === assignment.id && expectedIds.has(submission.student_id))
          const returned = relevant.filter(submission => submission.status === 'returned').length
          const pending = relevant.filter(submission => submission.status === 'submitted').length
          const submitted = returned + pending
          const unsubmitted = Math.max(0, expectedIds.size - submitted)
          const pastDue = Number.isFinite(deadline) && deadline <= now
          return {
            ...assignment,
            expected: expectedIds.size,
            submitted,
            returned,
            pending,
            missing: pastDue ? unsubmitted : 0,
            not_due: pastDue ? 0 : unsubmitted,
            joined_after_due: enrollments.filter(enrollment => {
              const joinedAt = Date.parse(enrollment.enrolled_at ?? enrollment.requested_at ?? '')
              return Number.isFinite(joinedAt) && Number.isFinite(deadline) && joinedAt > deadline
            }).length,
            late: relevant.filter(submission => submission.is_late).length,
          }
        })
        if (active) { setAssignmentRows(nextRows); setError('') }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load the assignment report.')
      } finally {
        pending = false
        if (active) setLoadingAssignments(false)
        if (refreshQueued && active) { refreshQueued = false; void load(false) }
      }
    }
    const refresh = () => { if (document.visibilityState === 'visible') void load(false) }
    void load(true)
    const channel = client.channel(`teacher-assignment-report-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments', filter: `class_id=eq.${classId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_enrollments', filter: `class_id=eq.${classId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assignment_submissions' }, payload => {
        const row = (payload.new ?? payload.old) as { assignment_id?: string }
        if (row.assignment_id && assignmentIds.has(row.assignment_id)) refresh()
      })
      .subscribe()
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); void client.removeChannel(channel) }
  }, [classId, refreshVersion, reportView])

  useEffect(() => {
    const client = supabase
    const scope = classId && reportView === 'assessments' ? classId : ''
    const scopeChanged = assessmentsScope.current !== scope
    if (scopeChanged) { assessmentsScope.current = scope; setAssessmentRows([]) }
    if (!client || !scope) { setLoadingAssessments(false); return }
    let active = true
    let pending = false
    let refreshQueued = false
    let quizIds = new Set<string>()
    const load = async (showLoading: boolean) => {
      if (pending) { refreshQueued = true; return }
      pending = true
      if (showLoading) { if (scopeChanged) setLoadingAssessments(true); setError('') }
      try {
        const [assessments, enrollments] = await Promise.all([
          fetchAllReportRows<ReportAssessment>((from, through) => client.from('quizzes').select('id,title,activity_type,opens_at,closes_at,archived_at').eq('class_id', classId).not('published_at', 'is', null).order('closes_at', { ascending: false }).order('id').range(from, through)),
          fetchAllReportRows<ReportEnrollment>((from, through) => client.from('class_enrollments').select('student_id,enrolled_at,requested_at').eq('class_id', classId).eq('status', 'enrolled').order('student_id').range(from, through)),
        ])
        quizIds = new Set(assessments.map(item => item.id))
        const attempts: ReportAttempt[] = []
        const quizIdList = [...quizIds]
        for (let index = 0; index < quizIdList.length; index += 100) {
          const ids = quizIdList.slice(index, index + 100)
          attempts.push(...await fetchAllReportRows<ReportAttempt>((from, through) => client.from('quiz_attempts').select('id,quiz_id,student_id,attempt_number,status,started_at,submitted_at,score,max_score,proctor_flag_count,proctor_locked_at').in('quiz_id', ids).order('id').range(from, through)))
        }
        const studentIds = [...new Set(enrollments.map(item => item.student_id))]
        const profileRows: ReportProfile[] = []
        for (let index = 0; index < studentIds.length; index += 200) {
          const ids = studentIds.slice(index, index + 200)
          profileRows.push(...await fetchAllReportRows<ReportProfile>((from, through) => client.from('profiles').select('id,first_name,middle_name,last_name,student_number').in('id', ids).order('id').range(from, through)))
        }
        const profiles = new Map(profileRows.map(profile => [profile.id, profile]))
        const now = Date.now()
        const nextRows = assessments.map(assessment => {
          const closesAt = Date.parse(assessment.closes_at)
          const expectedIds = new Set(enrollments.filter(enrollment => {
            const joinedAt = Date.parse(enrollment.enrolled_at ?? enrollment.requested_at ?? '')
            return !Number.isFinite(joinedAt) || !Number.isFinite(closesAt) || joinedAt <= closesAt
          }).map(enrollment => enrollment.student_id))
          const latestByStudent = new Map<string, ReportAttempt>()
          for (const attempt of attempts.filter(item => item.quiz_id === assessment.id && expectedIds.has(item.student_id))) {
            const current = latestByStudent.get(attempt.student_id)
            if (!current || attempt.attempt_number > current.attempt_number) latestByStudent.set(attempt.student_id, attempt)
          }
          const latest = [...latestByStudent.values()]
          const completed = latest.filter(attempt => attempt.status === 'submitted' || attempt.status === 'expired')
          const percentages = completed.filter(attempt => attempt.score !== null && attempt.max_score > 0).map(attempt => Number(attempt.score) / Number(attempt.max_score) * 100).filter(Number.isFinite)
          const isClosed = Number.isFinite(closesAt) && closesAt <= now
          const started = latest.length
          const students = enrollments.map(enrollment => {
            const profile = profiles.get(enrollment.student_id)
            const joinedAt = Date.parse(enrollment.enrolled_at ?? enrollment.requested_at ?? '')
            const enrolledAfterClose = Number.isFinite(joinedAt) && Number.isFinite(closesAt) && joinedAt > closesAt
            const attempt = latestByStudent.get(enrollment.student_id)
            return {
              student_id: enrollment.student_id,
              student_number: profile?.student_number ?? null,
              first_name: profile?.first_name ?? 'Student',
              middle_name: profile?.middle_name ?? null,
              last_name: profile?.last_name ?? '',
              enrolled_after_close: enrolledAfterClose,
              attempt_count: attempts.filter(item => item.quiz_id === assessment.id && item.student_id === enrollment.student_id).length,
              latest_status: attempt?.status ?? null,
              started_at: attempt?.started_at ?? null,
              submitted_at: attempt?.submitted_at ?? null,
              score: attempt?.score ?? null,
              max_score: attempt?.max_score ?? null,
              proctor_flag_count: attempt?.proctor_flag_count ?? 0,
              locked: Boolean(attempt?.proctor_locked_at),
            } satisfies AssessmentStudentReport
          }).sort((a, b) => Number(a.enrolled_after_close) - Number(b.enrolled_after_close) || a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name))
          return {
            ...assessment,
            expected: expectedIds.size,
            started,
            submitted: latest.filter(attempt => attempt.status === 'submitted').length,
            expired: latest.filter(attempt => attempt.status === 'expired').length,
            in_progress: latest.filter(attempt => attempt.status === 'in_progress').length,
            needs_grading: latest.filter(attempt => attempt.status === 'needs_grading').length,
            not_started: isClosed ? Math.max(0, expectedIds.size - started) : 0,
            joined_after_close: enrollments.filter(enrollment => {
              const joinedAt = Date.parse(enrollment.enrolled_at ?? enrollment.requested_at ?? '')
              return Number.isFinite(joinedAt) && Number.isFinite(closesAt) && joinedAt > closesAt
            }).length,
            locked: latest.filter(attempt => Boolean(attempt.proctor_locked_at)).length,
            average_percentage: percentages.length ? percentages.reduce((sum, value) => sum + value, 0) / percentages.length : null,
            students,
          }
        })
        if (active) { setAssessmentRows(nextRows); setError('') }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load the assessment report.')
      } finally {
        pending = false
        if (active) setLoadingAssessments(false)
        if (refreshQueued && active) { refreshQueued = false; void load(false) }
      }
    }
    const refresh = () => { if (document.visibilityState === 'visible') void load(false) }
    void load(true)
    const channel = client.channel(`teacher-assessment-report-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quizzes', filter: `class_id=eq.${classId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_enrollments', filter: `class_id=eq.${classId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_attempts' }, payload => {
        const row = (payload.new ?? payload.old) as { quiz_id?: string }
        if (row.quiz_id && quizIds.has(row.quiz_id)) refresh()
      })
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
    else if (reportView === 'grades') setLoadingGrades(true)
    else if (reportView === 'assignments') setLoadingAssignments(true)
    else setLoadingAssessments(true)
    setRefreshVersion(version => version + 1)
  }
  useEffect(() => {
    if (refreshing && !loadingClasses && !loadingRows && !loadingGrades && !loadingAssignments && !loadingAssessments) setRefreshing(false)
  }, [loadingAssignments, loadingAssessments, loadingClasses, loadingGrades, loadingRows, refreshing])
  const resetReportFilters = () => {
    if (reportView === 'attendance') {
      setFromDate(defaultDateRange.from)
      setThroughDate(defaultDateRange.through)
      setStudentSearch('')
      setAttendanceStatus('all')
    } else {
      setGradeStudentSearch('')
      setGradeStatus('all')
      setAssignmentSearch('')
      setAssignmentStatus('all')
      setAssessmentSearch('')
      setAssessmentStatus('all')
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
    setReportView(nextTab.dataset.reportTab === 'grades' ? 'grades' : nextTab.dataset.reportTab === 'assignments' ? 'assignments' : nextTab.dataset.reportTab === 'assessments' ? 'assessments' : 'attendance')
    nextTab.focus()
  }
  const hasActiveFilters = reportView === 'attendance'
    ? fromDate !== defaultDateRange.from || throughDate !== defaultDateRange.through || attendanceStatus !== 'all' || studentSearch.trim() !== ''
    : reportView === 'grades' ? gradeStatus !== 'all' || gradeStudentSearch.trim() !== ''
      : reportView === 'assignments' ? assignmentStatus !== 'all' || assignmentSearch.trim() !== ''
        : assessmentStatus !== 'all' || assessmentSearch.trim() !== ''

  const sessionCount = useMemo(() => new Set(rows.map(row => row.session_id)).size, [rows])
  const presentCount = rows.filter(row => row.attendance_status === 'present').length
  const absentCount = rows.length - presentCount
  const attendanceRate = rows.length ? Math.round(presentCount / rows.length * 100) : null
  const selectedClass = classes.find(item => item.id === classId)
  const selectedAssessment = assessmentRows.find(item => item.id === selectedAssessmentId)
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
  const visibleAssignmentRows = useMemo(() => {
    const query = assignmentSearch.trim().toLocaleLowerCase()
    return assignmentRows.filter(row => {
      const matchesSearch = !query || row.title.toLocaleLowerCase().includes(query)
      const matchesStatus = assignmentStatus === 'all' || (assignmentStatus === 'to-grade' ? row.pending > 0 : assignmentStatus === 'returned' ? row.returned > 0 : assignmentStatus === 'missing' ? row.missing > 0 : assignmentStatus === 'not-due' ? row.not_due > 0 : row.expected > 0 && row.submitted === row.expected)
      return matchesSearch && matchesStatus
    })
  }, [assignmentRows, assignmentSearch, assignmentStatus])
  const visibleAssessmentRows = useMemo(() => {
    const query = assessmentSearch.trim().toLocaleLowerCase()
    return assessmentRows.filter(row => {
      const matchesSearch = !query || row.title.toLocaleLowerCase().includes(query)
      const now = Date.now()
      const availability = row.archived_at ? 'archived' : Date.parse(row.opens_at) > now ? 'scheduled' : Date.parse(row.closes_at) <= now ? 'closed' : 'open'
      const matchesStatus = assessmentStatus === 'all' || (assessmentStatus === 'quiz' ? row.activity_type === 'quiz' : assessmentStatus === 'exam' ? row.activity_type === 'exam' : assessmentStatus === 'scheduled' ? availability === 'scheduled' : assessmentStatus === 'open' ? availability === 'open' : assessmentStatus === 'closed' ? availability === 'closed' || availability === 'archived' : assessmentStatus === 'in-progress' ? row.in_progress > 0 : assessmentStatus === 'to-grade' ? row.needs_grading > 0 : assessmentStatus === 'missed' ? row.not_started > 0 : row.locked > 0)
      return matchesSearch && matchesStatus
    })
  }, [assessmentRows, assessmentSearch, assessmentStatus])
  const exportCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Subject', 'Class', 'Date', 'Session', 'Student ID', 'Student name', 'Status', 'Checked in'],
      ...visibleAttendanceRows.map(row => [selectedClass?.subject_name ?? '', selectedClass?.name ?? '', new Date(row.session_started_at).toLocaleDateString(), row.session_title, row.student_number ?? '', [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '), row.attendance_status, row.checked_in_at ? new Date(row.checked_in_at).toLocaleString() : ''])]
    const blobUrl = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = blobUrl; link.download = `quorvia-attendance-${classId.slice(0, 8)}-${fromDate || 'all'}-to-${throughDate || 'today'}-${attendanceStatus}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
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
    const link = document.createElement('a'); link.href = blobUrl; link.download = `quorvia-published-grades-${classId.slice(0, 8)}-${localDate(new Date())}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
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
  const assignmentStats = assignmentRows.reduce((summary, row) => ({
    expected: summary.expected + row.expected,
    submitted: summary.submitted + row.submitted,
    returned: summary.returned + row.returned,
    pending: summary.pending + row.pending,
    missing: summary.missing + row.missing,
    notDue: summary.notDue + row.not_due,
    late: summary.late + row.late,
  }), { expected: 0, submitted: 0, returned: 0, pending: 0, missing: 0, notDue: 0, late: 0 })
  const exportAssignmentsCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Assignment', 'Due date', 'Status', 'Students expected', 'Submitted', 'To grade', 'Returned', 'Missing', 'Not submitted yet', 'Late submissions', 'Students joined after due date', 'Maximum points'],
      ...visibleAssignmentRows.map(row => [row.title, new Date(row.due_at).toLocaleString(), row.archived_at ? 'Closed' : 'Published', row.expected, row.submitted, row.pending, row.returned, row.missing, row.not_due, row.late, row.joined_after_due, row.max_points])]
    const url = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = `quorvia-assignment-report-${classId.slice(0, 8)}-${localDate(new Date())}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const assessmentStats = assessmentRows.reduce((summary, row) => ({
    assessments: summary.assessments + 1,
    expected: summary.expected + row.expected,
    started: summary.started + row.started,
    submitted: summary.submitted + row.submitted,
    needsGrading: summary.needsGrading + row.needs_grading,
    notStarted: summary.notStarted + row.not_started,
    locked: summary.locked + row.locked,
  }), { assessments: 0, expected: 0, started: 0, submitted: 0, needsGrading: 0, notStarted: 0, locked: 0 })
  const exportAssessmentsCsv = () => {
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const availability = (row: AssessmentReport) => row.archived_at ? 'Archived' : Date.parse(row.opens_at) > Date.now() ? 'Scheduled' : Date.parse(row.closes_at) <= Date.now() ? 'Closed' : 'Open'
    const values = [['Assessment', 'Type', 'Opens', 'Closes', 'Availability', 'Expected', 'Started', 'Submitted', 'Expired', 'In progress', 'Needs grading', 'Not started', 'Locked for review', 'Average completed score (%)', 'Joined after close'],
      ...visibleAssessmentRows.map(row => [row.title, row.activity_type, new Date(row.opens_at).toLocaleString(), new Date(row.closes_at).toLocaleString(), availability(row), row.expected, row.started, row.submitted, row.expired, row.in_progress, row.needs_grading, row.not_started, row.locked, row.average_percentage === null ? '' : row.average_percentage.toFixed(2), row.joined_after_close])]
    const url = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = `quorvia-assessment-report-${classId.slice(0, 8)}-${localDate(new Date())}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const exportSelectedAssessmentRoster = () => {
    if (!selectedAssessment) return
    const cell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const values = [['Student ID', 'First name', 'Middle name', 'Last name', 'Status', 'Attempts', 'Score', 'Maximum score', 'Proctor warnings', 'Locked', 'Joined after close', 'Started at', 'Submitted at'],
      ...selectedAssessment.students.map(student => {
        const status = student.enrolled_after_close ? 'Joined after close' : student.latest_status === 'in_progress' ? 'In progress' : student.latest_status === 'needs_grading' ? 'Needs grading' : student.latest_status === 'expired' ? 'Expired' : student.latest_status === 'submitted' ? 'Submitted' : Date.parse(selectedAssessment.closes_at) <= Date.now() ? 'Not started' : 'Not started yet'
        return [student.student_number ?? '', student.first_name, student.middle_name ?? '', student.last_name, status, student.attempt_count, student.score ?? '', student.max_score ?? '', student.proctor_flag_count, student.locked ? 'Yes' : 'No', student.enrolled_after_close ? 'Yes' : 'No', student.started_at ? new Date(student.started_at).toLocaleString() : '', student.submitted_at ? new Date(student.submitted_at).toLocaleString() : '']
      })]
    const url = URL.createObjectURL(new Blob([`\uFEFF${values.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = `quorvia-${selectedAssessment.activity_type}-roster-${selectedAssessment.id.slice(0, 8)}-${localDate(new Date())}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <div className="page-content teacher-reports-page">
    <header className="teacher-reports-heading"><div><span className="section-kicker">TEACHER WORKSPACE</span><h1>Class reports</h1><p>Review attendance, published grades, assignments, and quiz or exam progress for your classes.</p></div><div className="teacher-reports-heading-actions"><Button type="button" variant="outline" onClick={printReport} disabled={loadingClasses || loadingRows || loadingGrades || loadingAssignments || loadingAssessments || !classId}><Printer size={15} /> Print / Save PDF</Button><Button type="button" variant="outline" onClick={refreshReports} disabled={loadingClasses || loadingRows || loadingGrades || loadingAssignments || loadingAssessments}><RefreshCw size={15} className={refreshing ? 'teacher-report-refreshing' : ''} /> Refresh</Button><span className="teacher-reports-mark"><FileBarChart2 size={21} /></span></div></header>
    <div className="teacher-report-tabs" role="tablist" aria-label="Report type" onKeyDown={handleReportTabKeyDown}>
      <button type="button" id="teacher-report-tab-attendance" data-report-tab="attendance" aria-controls="teacher-report-content" role="tab" tabIndex={reportView === 'attendance' ? 0 : -1} aria-selected={reportView === 'attendance'} className={reportView === 'attendance' ? 'active' : ''} onClick={() => setReportView('attendance')}>Attendance</button>
      <button type="button" id="teacher-report-tab-grades" data-report-tab="grades" aria-controls="teacher-report-content" role="tab" tabIndex={reportView === 'grades' ? 0 : -1} aria-selected={reportView === 'grades'} className={reportView === 'grades' ? 'active' : ''} onClick={() => { setAttendanceDetailsOpen(false); setReportView('grades') }}>Published grades</button>
      <button type="button" id="teacher-report-tab-assignments" data-report-tab="assignments" aria-controls="teacher-report-content" role="tab" tabIndex={reportView === 'assignments' ? 0 : -1} aria-selected={reportView === 'assignments'} className={reportView === 'assignments' ? 'active' : ''} onClick={() => { setAttendanceDetailsOpen(false); setReportView('assignments') }}>Assignments</button>
      <button type="button" id="teacher-report-tab-assessments" data-report-tab="assessments" aria-controls="teacher-report-content" role="tab" tabIndex={reportView === 'assessments' ? 0 : -1} aria-selected={reportView === 'assessments'} className={reportView === 'assessments' ? 'active' : ''} onClick={() => { setAttendanceDetailsOpen(false); setReportView('assessments') }}>Quizzes &amp; exams</button>
    </div>
    {error && <div className="inline-error" role="alert">{error}{error.includes('get_class_attendance_report') && <span> Apply SQL step 20 from the supabase folder to enable attendance reports.</span>}{error.includes('get_teacher_published_grade_report') && <span> Apply SQL step 58 from the supabase folder to enable published grade reports.</span>}{error.includes('quiz_attempts') && <span> Apply SQL steps 12 and 79 from the supabase folder to enable quiz and exam progress.</span>}</div>}
    <section id="teacher-report-content" className="teacher-report-panel" role="tabpanel" aria-labelledby={reportView === 'attendance' ? 'teacher-report-tab-attendance' : reportView === 'grades' ? 'teacher-report-tab-grades' : reportView === 'assignments' ? 'teacher-report-tab-assignments' : 'teacher-report-tab-assessments'} tabIndex={0}>
      <div className={`teacher-report-toolbar ${reportView === 'grades' ? 'grades-view' : ''}`}>
        <label>Class<select value={classId} onChange={event => setClassId(event.target.value)} disabled={loadingClasses || !classes.length}><option value="">{loadingClasses ? 'Loading classes…' : 'Choose a class'}</option>{classes.map(item => <option value={item.id} key={item.id}>{item.subject_name ? `${item.subject_name} · ` : ''}{item.name}{item.section ? ` · ${item.section}` : ''}</option>)}</select></label>
        {reportView === 'attendance' && <><label>From<input type="date" value={fromDate} onChange={event => { const nextFrom = event.target.value; setFromDate(nextFrom); if (throughDate && throughDate < nextFrom) setThroughDate(nextFrom) }} /></label><label>Through<input type="date" min={fromDate || undefined} value={throughDate} onChange={event => setThroughDate(event.target.value)} /></label><label>Status<select value={attendanceStatus} onChange={event => setAttendanceStatus(event.target.value as 'all' | 'present' | 'absent')}><option value="all">All statuses</option><option value="present">Present</option><option value="absent">Absent</option></select></label><label>Find student<input type="search" value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="Name or Student ID" /></label><button type="button" className="teacher-report-export" onClick={exportCsv} disabled={!visibleAttendanceRows.length || loadingRows}><Download size={15} /> Export CSV</button></>}
        {reportView === 'grades' && <><label>Find student<input type="search" value={gradeStudentSearch} onChange={event => setGradeStudentSearch(event.target.value)} placeholder="Name or Student ID" /></label><label>Result<select value={gradeStatus} onChange={event => setGradeStatus(event.target.value as typeof gradeStatus)}><option value="all">All results</option><option value="passing">Passing</option><option value="not-passing">Not passing</option><option value="unavailable">Result unavailable</option></select></label><button type="button" className="teacher-report-export" onClick={exportGradesCsv} disabled={!visibleGradeRows.length || loadingGrades}><Download size={15} /> Export grades CSV</button></>}
        {reportView === 'assignments' && <><label>Find assignment<input type="search" value={assignmentSearch} onChange={event => setAssignmentSearch(event.target.value)} placeholder="Assignment title" /></label><label>Status<select value={assignmentStatus} onChange={event => setAssignmentStatus(event.target.value as typeof assignmentStatus)}><option value="all">All assignments</option><option value="to-grade">Needs grading</option><option value="returned">Has returned grades</option><option value="missing">Missing work</option><option value="not-due">Not submitted yet</option><option value="complete">All submitted</option></select></label><button type="button" className="teacher-report-export" onClick={exportAssignmentsCsv} disabled={!visibleAssignmentRows.length || loadingAssignments}><Download size={15} /> Export CSV</button></>}
        {reportView === 'assessments' && <><label>Find assessment<input type="search" value={assessmentSearch} onChange={event => setAssessmentSearch(event.target.value)} placeholder="Quiz or exam title" /></label><label>Status<select value={assessmentStatus} onChange={event => setAssessmentStatus(event.target.value as typeof assessmentStatus)}><option value="all">All assessments</option><option value="quiz">Quizzes</option><option value="exam">Exams</option><option value="scheduled">Scheduled</option><option value="open">Open now</option><option value="closed">Closed or archived</option><option value="in-progress">In progress</option><option value="to-grade">Needs grading</option><option value="missed">Not started after close</option><option value="locked">Locked for review</option></select></label><button type="button" className="teacher-report-export" onClick={exportAssessmentsCsv} disabled={!visibleAssessmentRows.length || loadingAssessments}><Download size={15} /> Export CSV</button></>}
      </div>
      {hasActiveFilters && <div className="teacher-report-filter-status"><span>Filtered results are shown below.</span><Button type="button" size="sm" variant="ghost" onClick={resetReportFilters}><RotateCcw size={14} /> Clear filters</Button></div>}
      {reportView === 'attendance' ? <>
        <div className="teacher-report-summary"><article><span>COMPLETED SESSIONS</span><strong>{loadingRows || (loadingClasses && !classes.length) ? '…' : sessionCount}</strong><small>{selectedClass ? `${selectedClass.subject_name ? `${selectedClass.subject_name} · ` : ''}${selectedClass.name}` : 'Selected class'}</small></article><article><span>PRESENT CHECK-INS</span><strong>{loadingRows ? '…' : presentCount}</strong><small>Recorded attendance</small></article><article><span>ABSENCES</span><strong>{loadingRows ? '…' : absentCount}</strong><small>Across completed sessions</small></article><article><span>ATTENDANCE RATE</span><strong>{loadingRows ? '…' : attendanceRate === null ? '—' : `${attendanceRate}%`}</strong><small>Present / recorded status</small></article></div>
        <div className="teacher-report-table-heading"><div><span className="section-kicker">ATTENDANCE DETAIL</span><h2>{selectedClass?.subject_name ?? selectedClass?.name ?? 'Choose a class'}</h2>{selectedClass?.subject_name && <small className="teacher-report-modal-class">{selectedClass.name}{selectedClass.section ? ` · ${selectedClass.section}` : ''}</small>}<small className="teacher-report-period">{fromDate || throughDate ? `${fromDate || 'All dates'} to ${throughDate || 'Today'}` : 'All dates'}</small></div><span className="teacher-report-row-count"><UsersRound size={14} />{visibleAttendanceRows.length}{visibleAttendanceRows.length !== rows.length ? ` of ${rows.length}` : ''} records</span></div>
        {((loadingRows || loadingClasses) && !rows.length && !classes.length) ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading the attendance report…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>{classesError ? 'Could not load your classes' : 'No classes yet'}</strong><p>{classesError ? 'Check your connection, then use Refresh to try again.' : 'Classes assigned to you will appear here.'}</p></div> : visibleAttendanceRows.length ? <Button type="button" variant="outline" className="teacher-attendance-details-open" onClick={() => setAttendanceDetailsOpen(true)} disabled={!visibleAttendanceRows.length}><ClipboardList size={15} /> View attendance details</Button> : (loadingRows || loadingClasses) ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading the attendance report…</p></div> : <div className="teacher-report-empty"><strong>No attendance records match these filters</strong><p>Clear the student search, choose All statuses, or try a wider date range.</p></div>}
      </> : reportView === 'grades' ? <>
        <div className="teacher-report-summary"><article><span>STUDENTS WITH PUBLISHED GRADES</span><strong>{loadingGrades || loadingClasses ? '…' : gradeRows.length}</strong><small>{selectedClass ? `${selectedClass.subject_name ? `${selectedClass.subject_name} · ` : ''}${selectedClass.name}` : 'Selected class'}</small></article><article><span>PASSING</span><strong>{loadingGrades ? '…' : passingGrades}</strong><small>Evaluated result</small></article><article><span>NOT PASSING</span><strong>{loadingGrades ? '…' : notPassingGrades}</strong><small>Evaluated result</small></article><article><span>CLASS AVERAGE</span><strong>{loadingGrades ? '…' : averageGrade === null ? '—' : `${averageGrade.toFixed(1)}%`}</strong><small>{percentages.length ? `Based on ${percentages.length} result${percentages.length === 1 ? '' : 's'}` : 'No percentages available'}</small></article></div>
        {!loadingGrades && unavailableGrades > 0 && <p className="teacher-report-unavailable-note">{unavailableGrades} {unavailableGrades === 1 ? 'result is' : 'results are'} awaiting an available pass/fail status. Use the Result filter to review them.</p>}
        <div className="teacher-report-table-heading"><div><span className="section-kicker">PUBLISHED GRADE DETAIL</span><h2>{selectedClass?.subject_name ?? selectedClass?.name ?? 'Choose a class'}</h2>{selectedClass?.subject_name && <small className="teacher-report-modal-class">{selectedClass.name}{selectedClass.section ? ` · ${selectedClass.section}` : ''}</small>}<small className="teacher-report-period">Published overall class grades</small></div><span className="teacher-report-row-count"><UsersRound size={14} />{visibleGradeRows.length}{visibleGradeRows.length !== gradeRows.length ? ` of ${gradeRows.length}` : ''} students</span></div>
        {((loadingGrades || loadingClasses) && !gradeRows.length && !classes.length) ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading published grades…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>{classesError ? 'Could not load your classes' : 'No classes yet'}</strong><p>{classesError ? 'Check your connection, then use Refresh to try again.' : 'Classes assigned to you will appear here.'}</p></div> : visibleGradeRows.length ? <div className="teacher-report-table-wrap" role="region" tabIndex={0} aria-label="Published grade report records"><table className="teacher-report-table teacher-grades-table"><thead><tr><th>Student</th><th>Student ID</th><th>Published %</th><th>Grade</th><th>Result</th><th>Published</th></tr></thead><tbody>{visibleGradeRows.map(row => <tr key={row.student_id}><td data-label="Student">{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td data-label="Student ID">{row.student_number ?? '—'}</td><td data-label="Published %">{row.published_percentage === null ? '—' : `${Number(row.published_percentage).toFixed(1)}%`}</td><td data-label="Grade">{row.published_grade_label ?? '—'}</td><td data-label="Result"><span className={`teacher-report-status ${row.is_passing === null ? 'unavailable' : row.is_passing ? 'present' : 'absent'}`}>{row.is_passing === null ? 'Unavailable' : row.is_passing ? 'Passing' : 'Not passing'}</span></td><td data-label="Published">{row.student_published_at ? new Date(row.student_published_at).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div> : (loadingGrades || loadingClasses) ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading published grades…</p></div> : <div className="teacher-report-empty"><strong>{gradeRows.length ? 'No published grades match these filters' : 'No grades have been published yet'}</strong><p>{gradeRows.length ? 'Clear the student search or result filter to see all published grades.' : 'Published class grades will appear here after you compute and release them.'}</p></div>}
      </> : reportView === 'assignments' ? <>
        <div className="teacher-report-summary"><article><span>PUBLISHED ASSIGNMENTS</span><strong>{loadingAssignments ? '…' : assignmentRows.length}</strong><small>{selectedClass ? `${selectedClass.subject_name ? `${selectedClass.subject_name} · ` : ''}${selectedClass.name}` : 'Selected class'}</small></article><article><span>SUBMISSIONS</span><strong>{loadingAssignments ? '…' : assignmentStats.submitted}</strong><small>{assignmentStats.expected} students expected across assignments</small></article><article><span>TO GRADE</span><strong>{loadingAssignments ? '…' : assignmentStats.pending}</strong><small>{assignmentStats.late} late submissions</small></article><article><span>RETURNED</span><strong>{loadingAssignments ? '…' : assignmentStats.returned}</strong><small>Graded and sent back</small></article><article><span>MISSING</span><strong>{loadingAssignments ? '…' : assignmentStats.missing}</strong><small>{assignmentStats.notDue} not submitted yet</small></article></div>
        <div className="teacher-report-table-heading"><div><span className="section-kicker">ASSIGNMENT PROGRESS</span><h2>{selectedClass?.subject_name ?? selectedClass?.name ?? 'Choose a class'}</h2>{selectedClass?.subject_name && <small className="teacher-report-modal-class">{selectedClass.name}{selectedClass.section ? ` · ${selectedClass.section}` : ''}</small>}<small className="teacher-report-period">Submission progress based on each assignment deadline and enrollment date.</small></div><span className="teacher-report-row-count"><ClipboardList size={14} />{visibleAssignmentRows.length}{visibleAssignmentRows.length !== assignmentRows.length ? ` of ${assignmentRows.length}` : ''} assignments</span></div>
        {(loadingAssignments || loadingClasses) && !assignmentRows.length ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading assignment progress…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>{classesError ? 'Could not load your classes' : 'No classes yet'}</strong><p>{classesError ? 'Check your connection, then use Refresh to try again.' : 'Classes assigned to you will appear here.'}</p></div> : visibleAssignmentRows.length ? <div className="teacher-report-table-wrap" role="region" tabIndex={0} aria-label="Assignment progress report"><table className="teacher-report-table teacher-grades-table"><thead><tr><th>Assignment</th><th>Due</th><th>Submitted</th><th>To grade</th><th>Returned</th><th>Missing</th><th>Not submitted yet</th><th>Late</th></tr></thead><tbody>{visibleAssignmentRows.map(row => <tr key={row.id}><td data-label="Assignment"><strong>{row.title}</strong>{row.joined_after_due > 0 && <small>{row.joined_after_due} joined after due date</small>}{row.archived_at && <small>Closed to new submissions</small>}</td><td data-label="Due">{new Date(row.due_at).toLocaleDateString()}</td><td data-label="Submitted">{row.submitted} / {row.expected}</td><td data-label="To grade">{row.pending}</td><td data-label="Returned">{row.returned}</td><td data-label="Missing">{row.missing}</td><td data-label="Not submitted yet">{row.not_due}</td><td data-label="Late">{row.late}</td></tr>)}</tbody></table></div> : loadingAssignments || loadingClasses ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading assignment progress…</p></div> : <div className="teacher-report-empty"><strong>{assignmentRows.length ? 'No assignments match these filters' : 'No published assignments yet'}</strong><p>{assignmentRows.length ? 'Clear the assignment search or status filter to see all assignments.' : 'Published assignments will appear here after you share them with your class.'}</p></div>}
      </> : <>
        <div className="teacher-report-summary"><article><span>PUBLISHED ASSESSMENTS</span><strong>{loadingAssessments ? '…' : assessmentStats.assessments}</strong><small>{selectedClass ? `${selectedClass.subject_name ? `${selectedClass.subject_name} · ` : ''}${selectedClass.name}` : 'Selected class'}</small></article><article><span>STUDENTS STARTED</span><strong>{loadingAssessments ? '…' : assessmentStats.started}</strong><small>{assessmentStats.expected} expected across assessments</small></article><article><span>NEEDS GRADING</span><strong>{loadingAssessments ? '…' : assessmentStats.needsGrading}</strong><small>Written responses awaiting review</small></article><article><span>NOT STARTED</span><strong>{loadingAssessments ? '…' : assessmentStats.notStarted}</strong><small>{assessmentStats.locked} locked for teacher review</small></article></div>
        <div className="teacher-report-table-heading"><div><span className="section-kicker">QUIZ &amp; EXAM PROGRESS</span><h2>{selectedClass?.subject_name ?? selectedClass?.name ?? 'Choose a class'}</h2>{selectedClass?.subject_name && <small className="teacher-report-modal-class">{selectedClass.name}{selectedClass.section ? ` · ${selectedClass.section}` : ''}</small>}<small className="teacher-report-period">Latest attempt per student; missed starts count only after an assessment closes.</small></div><span className="teacher-report-row-count"><ClipboardList size={14} />{visibleAssessmentRows.length}{visibleAssessmentRows.length !== assessmentRows.length ? ` of ${assessmentRows.length}` : ''} assessments</span></div>
        {(loadingAssessments || loadingClasses) && !assessmentRows.length ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading quiz and exam progress…</p></div> : !classes.length ? <div className="teacher-report-empty"><strong>{classesError ? 'Could not load your classes' : 'No classes yet'}</strong><p>{classesError ? 'Check your connection, then use Refresh to try again.' : 'Classes assigned to you will appear here.'}</p></div> : visibleAssessmentRows.length ? <div className="teacher-report-table-wrap" role="region" tabIndex={0} aria-label="Quiz and exam progress report"><table className="teacher-report-table teacher-grades-table"><thead><tr><th>Assessment</th><th>Type</th><th>Availability</th><th>Closes</th><th>Started</th><th>Submitted</th><th>In progress</th><th>Needs grading</th><th>Not started</th><th>Locked</th><th>Average score</th></tr></thead><tbody>{visibleAssessmentRows.map(row => <tr key={row.id}><td data-label="Assessment"><button type="button" className="teacher-report-assessment-open" onClick={() => setSelectedAssessmentId(row.id)}>{row.title}</button>{row.joined_after_close > 0 && <small>{row.joined_after_close} joined after close</small>}{row.archived_at && <small>Archived</small>}</td><td data-label="Type">{row.activity_type === 'exam' ? 'Exam' : 'Quiz'}</td><td data-label="Availability">{row.archived_at ? 'Archived' : Date.parse(row.opens_at) > Date.now() ? 'Scheduled' : Date.parse(row.closes_at) <= Date.now() ? 'Closed' : 'Open'}</td><td data-label="Closes">{new Date(row.closes_at).toLocaleDateString()}</td><td data-label="Started">{row.started} / {row.expected}</td><td data-label="Submitted">{row.submitted}{row.expired ? ` · ${row.expired} expired` : ''}</td><td data-label="In progress">{row.in_progress}</td><td data-label="Needs grading">{row.needs_grading}</td><td data-label="Not started">{row.not_started}</td><td data-label="Locked">{row.locked}</td><td data-label="Average score">{row.average_percentage === null ? '—' : `${row.average_percentage.toFixed(1)}%`}</td></tr>)}</tbody></table></div> : loadingAssessments || loadingClasses ? <div className="teacher-report-empty"><span className="loading-mark" /><p>Loading quiz and exam progress…</p></div> : <div className="teacher-report-empty"><strong>{assessmentRows.length ? 'No assessments match these filters' : 'No published quizzes or exams yet'}</strong><p>{assessmentRows.length ? 'Clear the assessment search or status filter to see all results.' : 'Published quizzes and exams will appear here after you share them with your class.'}</p></div>}
      </>}
    </section>
    {attendanceDetailsOpen && reportView === 'attendance' && createPortal(<div className="classwork-modal-backdrop teacher-report-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setAttendanceDetailsOpen(false) }}><section ref={attendanceDialogRef} className="classwork-modal teacher-report-attendance-modal" role="dialog" aria-modal="true" aria-labelledby="teacher-attendance-details-title" aria-describedby="teacher-attendance-details-summary"><div className="classwork-modal-heading"><div><span className="section-kicker">ATTENDANCE DETAILS</span><h2 id="teacher-attendance-details-title">{selectedClass?.subject_name ?? selectedClass?.name ?? 'Choose a class'}</h2><p className="teacher-report-modal-class">{selectedClass ? `${selectedClass.name}${selectedClass.section ? ` · ${selectedClass.section}` : ''}` : 'Class details'}</p></div><button ref={attendanceDialogCloseRef} type="button" className="icon-button teacher-report-modal-close" aria-label="Close attendance details" onClick={() => setAttendanceDetailsOpen(false)}><X size={18} /></button></div><div id="teacher-attendance-details-summary" className="teacher-report-modal-summary"><span>{fromDate || throughDate ? `${fromDate || 'All dates'} through ${throughDate || 'Today'}` : 'All dates'} · {visibleAttendanceRows.length} attendance {visibleAttendanceRows.length === 1 ? 'record' : 'records'}</span><Button type="button" size="sm" variant="outline" onClick={printAttendanceDetails}><Printer size={14} /> Print / Save PDF</Button></div><div className="teacher-report-table-wrap" role="region" tabIndex={0} aria-label="Attendance details for selected class"><table className="teacher-report-table teacher-attendance-table"><thead><tr><th>Date</th><th>Session</th><th>Student</th><th>Student ID</th><th>Status</th><th>Check-in</th></tr></thead><tbody>{visibleAttendanceRows.map((row, index) => <tr key={`${row.session_id}-${row.student_id}-${index}`}><td data-label="Date">{new Date(row.session_started_at).toLocaleDateString()}</td><td data-label="Session">{row.session_title}</td><td data-label="Student">{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')}</td><td data-label="Student ID">{row.student_number ?? '—'}</td><td data-label="Status"><span className={`teacher-report-status ${row.attendance_status}`}>{row.attendance_status}</span></td><td data-label="Check-in">{row.checked_in_at ? new Date(row.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}</td></tr>)}</tbody></table></div></section></div>, document.body)}
    {selectedAssessment && reportView === 'assessments' && createPortal(<div className="classwork-modal-backdrop teacher-report-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedAssessmentId('') }}><section ref={assessmentDialogRef} className="classwork-modal teacher-report-attendance-modal" role="dialog" aria-modal="true" aria-labelledby="teacher-assessment-details-title"><div className="classwork-modal-heading"><div><span className="section-kicker">ASSESSMENT ROSTER</span><h2 id="teacher-assessment-details-title">{selectedAssessment.title}</h2><p className="teacher-report-modal-class">{selectedAssessment.activity_type === 'exam' ? 'Exam' : 'Quiz'} · closes {new Date(selectedAssessment.closes_at).toLocaleString()}</p></div><button ref={assessmentDialogCloseRef} type="button" className="icon-button teacher-report-modal-close" aria-label="Close assessment roster" onClick={() => setSelectedAssessmentId('')}><X size={18} /></button></div><div className="teacher-report-modal-summary"><span>{selectedAssessment.expected} expected · {selectedAssessment.joined_after_close} joined after close</span><Button type="button" size="sm" variant="outline" onClick={exportSelectedAssessmentRoster} disabled={!selectedAssessment.students.length}><Download size={14} /> Export roster CSV</Button></div>{selectedAssessment.students.length ? <div className="teacher-report-table-wrap" role="region" tabIndex={0} aria-label="Student attempts for selected assessment"><table className="teacher-report-table teacher-grades-table"><thead><tr><th>Student</th><th>Student ID</th><th>Status</th><th>Attempts</th><th>Score</th><th>Warnings</th><th>Started</th></tr></thead><tbody>{selectedAssessment.students.map(student => { const status = student.enrolled_after_close ? 'Joined after close' : student.latest_status === 'in_progress' ? 'In progress' : student.latest_status === 'needs_grading' ? 'Needs grading' : student.latest_status === 'expired' ? 'Expired' : student.latest_status === 'submitted' ? 'Submitted' : Date.parse(selectedAssessment.closes_at) <= Date.now() ? 'Not started' : 'Not started yet'; return <tr key={student.student_id}><td data-label="Student">{[student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ')}</td><td data-label="Student ID">{student.student_number ?? '—'}</td><td data-label="Status"><span className={`teacher-report-status ${student.enrolled_after_close || status === 'Not started' ? 'absent' : status === 'Needs grading' || status === 'In progress' ? 'unavailable' : 'present'}`}>{status}{student.locked ? ' · Locked' : ''}</span></td><td data-label="Attempts">{student.attempt_count}</td><td data-label="Score">{student.score === null || student.max_score === null ? '—' : `${student.score} / ${student.max_score}`}</td><td data-label="Warnings">{student.proctor_flag_count}</td><td data-label="Started">{student.started_at ? new Date(student.started_at).toLocaleString() : '—'}</td></tr> })}</tbody></table></div> : <div className="teacher-report-empty"><strong>No enrolled students yet</strong><p>Approved class members will appear here.</p></div>}</section></div>, document.body)}
  </div>
}
