import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { ArrowDown, ArrowRight, ArrowUp, Camera, CheckCircle2, CircleHelp, Clock3, Copy, Download, Eye, KeyRound, Mic, Plus, RefreshCw, RotateCcw, Search, Send, ShieldCheck, SquarePen, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import '../styles-exam.css'
import { Button } from './ui/button'
const QuizProctoring = lazy(() => import('./QuizProctoring').then(module => ({ default: module.QuizProctoring })))

class ProctoringLoadBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) return <div className="quiz-proctor-error" role="alert"><strong>Live monitoring could not load.</strong><span>Check your connection, then reload Quorvia before continuing the assessment.</span><button type="button" onClick={() => window.location.reload()}>Reload Quorvia</button></div>
    return this.props.children
  }
}

type Topic = { id: string; name: string }
type TeacherClass = { id: string; name: string; section: string | null }
type Question = { id: string; class_id: string; topic_id: string | null; author_id: string; question_type: 'multiple_choice' | 'multiple_select' | 'true_false' | 'short_answer' | 'numeric'; prompt: string; options: string[] | null; answer_index: number | null; answer_indices: number[] | null; explanation: string; expected_response: string; numeric_tolerance: number; auto_grade_exact: boolean; points: number }
const remapChoiceIndices = (previousChoices: string[], nextChoices: string[], selectedIndices: number[]) => {
  const mapped: number[] = []
  for (const selectedIndex of selectedIndices) {
    const choice = previousChoices[selectedIndex]
    if (choice === undefined) continue
    const occurrence = previousChoices.slice(0, selectedIndex).filter(value => value === choice).length
    let seen = 0
    const nextIndex = nextChoices.findIndex(value => value === choice && seen++ === occurrence)
    if (nextIndex >= 0) mapped.push(nextIndex)
  }
  return [...new Set(mapped)].sort((a, b) => a - b)
}
type Quiz = { id: string; class_id: string; activity_type: 'quiz' | 'exam'; topic_id: string | null; grading_period_id: string | null; author_id: string; title: string; instructions: string; opens_at: string; closes_at: string; time_limit_minutes: number; attempts_allowed: number; shuffle_questions: boolean; published_at: string | null; archived_at: string | null; results_released_at: string | null }
type Attempt = { id: string; quiz_id: string; student_id: string; attempt_number: number; status: 'in_progress' | 'needs_grading' | 'submitted' | 'expired'; started_at: string; ends_at: string; submitted_at: string | null; score: number | null; max_score: number; time_expired: boolean; proctor_flag_count?: number; proctor_locked_at?: string | null; proctor_remaining_seconds?: number | null }
type MissedExamRequest = { id: string; quiz_id: string; class_id: string; student_id: string; reason: string; status: 'pending' | 'code_issued' | 'declined' | 'completed'; created_at: string }
type ProctorFlag = { id: string; attempt_id: string; flag_code: string; message: string; created_at: string }
type StudentProfile = { id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null }
type StudentEnrollment = { student_id: string; enrolled_at: string | null; requested_at: string | null }
type SafeQuestion = { question_id: string; question_type: 'multiple_choice' | 'multiple_select' | 'true_false' | 'short_answer' | 'numeric'; prompt: string; options: string[] | null; points: number; position: number; selected_index: number | null; selected_indices: number[] | null; response_text: string | null }
type SubmitResult = { status: 'submitted' | 'needs_grading' | 'expired'; score: number; max_score: number; answered?: number; pending_manual?: number; time_expired?: boolean }
type TeacherResponse = { id: string; attempt_id: string; question_id: string; prompt: string; expected_response: string; auto_grade_exact: boolean; question_type: Question['question_type']; options: string[] | null; answer_index: number | null; answer_indices: number[] | null; response_text: string | null; selected_index: number | null; selected_indices: number[] | null; is_correct: boolean | null; points_awarded: number | null; manual_points_awarded: number | null; teacher_feedback: string | null; max_points: number }
type StudentResponse = { question_id: string; prompt: string; response_text: string; points: number; awarded_points: number | null; feedback: string | null }
type StudentReviewQuestion = { question_id: string; prompt: string; question_type: Question['question_type']; options: string[] | null; student_selected_index: number | null; student_selected_indices: number[] | null; student_response: string | null; correct_indices: number[] | null; accepted_response: string | null; explanation: string | null; is_correct: boolean | null; points: number; points_awarded: number | null; teacher_feedback: string | null }
type StudentAttemptReview = { released: boolean; released_at: string | null; questions: StudentReviewQuestion[] }
type AssessmentPreview = { title: string; activity: 'quiz' | 'exam'; instructions: string; timeLimit: string; attempts: string; shuffled: boolean; questions: Question[] }
type QuestionDraftPreview = { prompt: string; question_type: Question['question_type']; options: string[]; points: string }
const questionFields = 'id,class_id,topic_id,author_id,question_type,prompt,options,answer_index,answer_indices,explanation,expected_response,numeric_tolerance,auto_grade_exact,points'
const quizFields = 'id,class_id,activity_type,topic_id,grading_period_id,author_id,title,instructions,opens_at,closes_at,time_limit_minutes,attempts_allowed,shuffle_questions,published_at,archived_at,results_released_at'
const attemptFields = 'id,quiz_id,student_id,attempt_number,status,started_at,ends_at,submitted_at,score,max_score,time_expired,proctor_flag_count,proctor_locked_at,proctor_remaining_seconds'
const legacyAttemptFields = 'id,quiz_id,student_id,attempt_number,status,started_at,ends_at,submitted_at,score,max_score,time_expired'
const localDateTime = (value: Date) => new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

const explainMediaAccessError = (cause: unknown) => {
  const name = typeof cause === 'object' && cause !== null && 'name' in cause ? String(cause.name) : ''
  const message = cause instanceof Error ? cause.message : 'The browser did not grant camera and microphone access.'
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera and microphone permission was denied. In iPhone/iPad Safari, open the aA menu beside the address bar and allow Camera and Microphone in Website Settings. In Android Chrome, open the site information icon beside the address bar and allow both permissions. Return here and try again. Your saved answers remain safe if you are resuming.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'This device could not find a camera and microphone. Connect or enable both devices, then try again. Your saved answers remain safe if you are resuming.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The camera or microphone is busy or blocked by another app. Close other camera/video apps, then try again. Your saved answers remain safe if you are resuming.'
  }
  if (name === 'SecurityError') {
    return 'Camera and microphone access requires a secure HTTPS connection. Open Quorvia from its secure website, then try again.'
  }
  return `${message} Your saved answers remain safe if you are resuming.`
}

export function QuizzesPanel({ classId, userId, topics, canManage }: { classId: string; userId: string; topics: Topic[]; canManage: boolean }) {
  const location = useLocation()
  const notificationFocus = new URLSearchParams(location.search).get('focus')
  const notificationAttempt = new URLSearchParams(location.search).get('attempt')
  const notificationQuiz = new URLSearchParams(location.search).get('quiz')
  const notificationArchived = new URLSearchParams(location.search).get('archived') === 'true'
  const notificationRequest = new URLSearchParams(location.search).get('request')
  const notificationResumeAttempt = new URLSearchParams(location.search).get('resumeAttempt')
  const notificationTarget = notificationFocus === 'assessment-published' || notificationFocus === 'quiz-review' ? notificationQuiz : notificationFocus === 'exam-request' ? notificationRequest : notificationAttempt
  const notificationKey = notificationFocus === 'quiz-submission' || notificationFocus === 'quiz-review' || notificationFocus === 'assessment-published' || notificationFocus === 'exam-request'
    ? `${notificationFocus}:${notificationTarget ?? ''}` : null
  const lastNotificationKey = useRef(notificationKey)
  const [questions, setQuestions] = useState<Question[]>([])
  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [showArchived, setShowArchived] = useState(false)
  const [assessmentSearch, setAssessmentSearch] = useState('')
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [missedExamRequests, setMissedExamRequests] = useState<MissedExamRequest[]>([])
  const [proctorFlags, setProctorFlags] = useState<ProctorFlag[]>([])
  const [issuedAccessCodes, setIssuedAccessCodes] = useState<Record<string, { code: string; expiresAt: string }>>({})
  const [copiedAccessCodeKey, setCopiedAccessCodeKey] = useState('')
  const [students, setStudents] = useState<StudentProfile[]>([])
  const [enrolledStudentIds, setEnrolledStudentIds] = useState<string[]>([])
  const [enrollmentTimeByStudent, setEnrollmentTimeByStudent] = useState<Record<string, string | null>>({})
  const [teacherResponses, setTeacherResponses] = useState<TeacherResponse[]>([])
  const [studentResponses, setStudentResponses] = useState<Record<string, StudentResponse[]>>({})
  const [studentReviews, setStudentReviews] = useState<Record<string, StudentAttemptReview>>({})
  const [activeQuiz, setActiveQuiz] = useState('')
  const [activeAttempt, setActiveAttempt] = useState<Attempt | null>(null)
  const [screenPaused, setScreenPaused] = useState(false)
  const [focusLossCount, setFocusLossCount] = useState(0)
  const [proctorStream, setProctorStream] = useState<MediaStream | null>(null)
  const [proctorLocked, setProctorLocked] = useState(false)
  const [lockoutDismissed, setLockoutDismissed] = useState(false)
  const [resumeCode, setResumeCode] = useState('')
  const [resumeCodeBusy, setResumeCodeBusy] = useState(false)
  const resumeCodeBusyRef = useRef(false)
  const [watchAttemptId, setWatchAttemptId] = useState('')
  const [safeQuestions, setSafeQuestions] = useState<SafeQuestion[]>([])
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [multiAnswers, setMultiAnswers] = useState<Record<string, number[]>>({})
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({})
  const [questionType, setQuestionType] = useState<'multiple_choice' | 'multiple_select' | 'true_false' | 'short_answer' | 'numeric'>('multiple_choice')
  const [multipleChoiceAnswerIndex, setMultipleChoiceAnswerIndex] = useState(0)
  const [trueFalseAnswerIndex, setTrueFalseAnswerIndex] = useState(0)
  const [questionDraftPreview, setQuestionDraftPreview] = useState<QuestionDraftPreview>({ prompt: '', question_type: 'multiple_choice', options: [], points: '1' })
  const [questionModalOpen, setQuestionModalOpen] = useState(false)
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)
  const [copyQuestion, setCopyQuestion] = useState<Question | null>(null)
  const [copyTargets, setCopyTargets] = useState<TeacherClass[]>([])
  const [copyTargetId, setCopyTargetId] = useState('')
  const [quizModalOpen, setQuizModalOpen] = useState(false)
  const [draftToDiscard, setDraftToDiscard] = useState<Quiz | null>(null)
  const [quizConfirmation, setQuizConfirmation] = useState<{ kind: 'archive' | 'release'; quiz: Quiz } | null>(null)
  const [codeToReplace, setCodeToReplace] = useState<{ attemptId: string; quizTitle: string; studentName: string } | null>(null)
  const [assessmentPreview, setAssessmentPreview] = useState<AssessmentPreview | null>(null)
  const [choiceText, setChoiceText] = useState('')
  const [correctChoiceIndices, setCorrectChoiceIndices] = useState<number[]>([])
  const [bankSearch, setBankSearch] = useState('')
  const [bankTypeFilter, setBankTypeFilter] = useState<'all' | 'multiple_choice' | 'multiple_select' | 'true_false' | 'short_answer' | 'numeric'>('all')
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([])
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<SubmitResult | null>(null)
  const [submitReviewOpen, setSubmitReviewOpen] = useState(false)
  const [saveStates, setSaveStates] = useState<Record<string, 'saving' | 'saved' | 'error'>>({})
  const [clock, setClock] = useState(Date.now())
  const remainingSeconds = activeAttempt ? Math.max(0, Math.ceil((new Date(activeAttempt.ends_at).getTime() - clock) / 1000)) : 0
  const saveTimers = useRef(new Map<string, number>())
  const dirtyAnswers = useRef(new Map<string, { version: number; selected_index?: number; selected_indices?: number[]; response_text?: string }>() )
  const saveQueues = useRef(new Map<string, Promise<unknown>>())
  const saveVersion = useRef(0)
  const quizFormRef = useRef<HTMLFormElement | null>(null)
  const questionFormRef = useRef<HTMLFormElement | null>(null)
  const quizDialogRef = useRef<HTMLElement | null>(null)
  const quizCloseRef = useRef<HTMLButtonElement | null>(null)
  const questionDialogRef = useRef<HTMLElement | null>(null)
  const questionCloseRef = useRef<HTMLButtonElement | null>(null)
  const activeEditorDialogRef = useRef<'question' | 'quiz' | null>(null)
  const editorReturnFocusRef = useRef<HTMLElement | null>(null)
  const questionReturnFocusRef = useRef<HTMLElement | null>(null)
  const loadSequence = useRef(0)
  const quizIdsForRealtime = useRef(new Set<string>())

  const syncAssessmentCloseMinimum = () => {
    const form = quizFormRef.current
    const opensInput = form?.elements.namedItem('opens_at') as HTMLInputElement | null
    const closesInput = form?.elements.namedItem('closes_at') as HTMLInputElement | null
    if (!opensInput || !closesInput) return
    const opensAt = opensInput.value ? new Date(opensInput.value) : null
    closesInput.min = opensAt && Number.isFinite(opensAt.getTime()) ? localDateTime(new Date(opensAt.getTime() + 60_000)) : ''
    if (closesInput.min && closesInput.value && closesInput.value < closesInput.min) closesInput.value = ''
  }

  const syncQuestionDraftPreview = (form: HTMLFormElement) => {
    const values = new FormData(form)
    const type = String(values.get('question_type') ?? questionType) as Question['question_type']
    const choices = String(values.get('options') ?? '').split('\n').map(value => value.trim()).filter(Boolean)
    setQuestionDraftPreview({ prompt: String(values.get('prompt') ?? ''), question_type: type, options: type === 'true_false' ? ['True', 'False'] : type === 'multiple_choice' || type === 'multiple_select' ? choices : [], points: String(values.get('points') ?? '1') })
  }

  useEffect(() => {
    const previous = activeEditorDialogRef.current
    const current: 'question' | 'quiz' | null = questionModalOpen ? 'question' : quizModalOpen ? 'quiz' : null
    if (!previous && current) editorReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (previous === 'quiz' && current === 'question') questionReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (previous === 'question' && current === 'quiz' && questionReturnFocusRef.current?.isConnected) questionReturnFocusRef.current.focus()
    if (!current) {
      if (editorReturnFocusRef.current?.isConnected) editorReturnFocusRef.current.focus()
      editorReturnFocusRef.current = null
      questionReturnFocusRef.current = null
    } else if (!previous) {
      ;(current === 'question' ? questionCloseRef.current : quizCloseRef.current)?.focus()
    }
    activeEditorDialogRef.current = current
    if (!current) return
    const dialog = current === 'question' ? questionDialogRef.current : quizDialogRef.current
    const closeDialog = () => {
      if (busyRef.current) return
      if (current === 'question') { setQuestionModalOpen(false); setEditingQuestionId(null) }
      else setQuizModalOpen(false)
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeDialog(); return }
      if (event.key !== 'Tab' || !dialog) return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'))
      if (!focusable.length) { event.preventDefault(); return }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [questionModalOpen, quizModalOpen])

  useEffect(() => {
    const openAction = (event: Event) => {
      const action = (event as CustomEvent<string>).detail
      if (action === 'question') setQuestionModalOpen(true)
      if (action === 'quiz') { quizFormRef.current?.reset(); setEditingDraftId(null); setSelectedQuestions([]); setAssessmentPreview(null); setQuizModalOpen(true) }
    }
    window.addEventListener('quorvia:classwork-action', openAction)
    return () => window.removeEventListener('quorvia:classwork-action', openAction)
  }, [])

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    if (!supabase) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    const client = supabase
    try {
    const [quizResult, questionResult] = await Promise.all([
      (() => {
        let query = client.from('quizzes').select(quizFields).eq('class_id', classId).order('opens_at')
        if (canManage) query = showArchived ? query.not('archived_at', 'is', null) : query.is('archived_at', null)
        else query = query.not('published_at', 'is', null)
        return query
      })(),
      canManage ? client.from('question_bank').select(questionFields).eq('class_id', classId).order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
    ])
    if (!isLatest()) return
    if (quizResult.error) setError(quizResult.error.message)
    if (questionResult.error) setError(questionResult.error.message)
    const quizRows = (quizResult.data ?? []) as Quiz[]
    quizIdsForRealtime.current = new Set(quizRows.map(quiz => quiz.id))
    setQuestions((questionResult.data ?? []) as Question[])
    if (quizRows.length) {
      const { error: expiryError } = await client.rpc('finalize_expired_quiz_attempts', { target_class: classId })
      if (!isLatest()) return
      if (expiryError) setError(expiryError.message)
      const createAttemptQuery = (fields: string) => {
        let query = client.from('quiz_attempts').select(fields).in('quiz_id', quizRows.map(quiz => quiz.id)).order('attempt_number', { ascending: false })
        if (!canManage) query = query.eq('student_id', userId)
        return query
      }
      let { data, error: attemptError } = await createAttemptQuery(attemptFields)
      if (!isLatest()) return
      if (attemptError?.code === '42703') {
        ({ data, error: attemptError } = await createAttemptQuery(legacyAttemptFields))
        if (!isLatest()) return
      }
      if (attemptError) setError(attemptError.message)
      const attemptRows = (data ?? []) as unknown as Attempt[]
      setQuizzes(canManage ? quizRows : quizRows.filter(quiz => !quiz.archived_at || attemptRows.some(attempt => attempt.quiz_id === quiz.id)))
      setAttempts(attemptRows)
      if (canManage) {
        const [{ data: requestRows, error: requestError }, { data: flagRows, error: flagError }] = await Promise.all([
          client.from('missed_exam_requests').select('id,quiz_id,class_id,student_id,reason,status,created_at').in('quiz_id', quizRows.map(quiz => quiz.id)).order('created_at', { ascending: false }),
          attemptRows.length ? client.from('quiz_proctor_flags').select('id,attempt_id,flag_code,message,created_at').in('attempt_id', attemptRows.map(attempt => attempt.id)).order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
        ])
        if (!isLatest()) return
        if (requestError) setError(`Apply Supabase SQL step 79 to review missed exams. ${requestError.message}`)
        if (flagError) setError(`Apply Supabase SQL step 79 to review proctor flags. ${flagError.message}`)
        setMissedExamRequests((requestRows ?? []) as MissedExamRequest[])
        setProctorFlags((flagRows ?? []) as ProctorFlag[])
        const attemptIds = attemptRows.filter(attempt => attempt.status !== 'in_progress').map(attempt => attempt.id)
        if (attemptIds.length) {
          const { data: answerRows, error: answerError } = await client.from('quiz_attempt_answers').select('id,attempt_id,question_id,response_text,selected_index,selected_indices,is_correct,points_awarded,manual_points_awarded,teacher_feedback').in('attempt_id', attemptIds)
          if (!isLatest()) return
          if (answerError) setError(answerError.message)
          const rawAnswers = (answerRows ?? []) as Omit<TeacherResponse, 'prompt' | 'max_points'>[]
          const qIds = [...new Set(rawAnswers.map(answer => answer.question_id))]
          const prompts = new Map((questionResult.data ?? []).map((question: Record<string, unknown>) => [String(question.id), question]))
          if (qIds.length) {
            const { data: bankRows, error: bankError } = await client.from('question_bank').select('id,prompt,points,expected_response,auto_grade_exact,question_type,options,answer_index,answer_indices').in('id', qIds)
            if (!isLatest()) return
            if (bankError) setError(bankError.message)
            for (const row of bankRows ?? []) prompts.set(row.id, row)
          }
          setTeacherResponses(rawAnswers.map(answer => {
            const question = prompts.get(answer.question_id) as { prompt?: string; points?: number; expected_response?: string; auto_grade_exact?: boolean; question_type?: Question['question_type']; options?: string[] | null; answer_index?: number | null; answer_indices?: number[] | null } | undefined
            return { ...answer, prompt: question?.prompt ?? 'Question', expected_response: question?.expected_response ?? '', auto_grade_exact: question?.auto_grade_exact ?? false, question_type: question?.question_type ?? 'multiple_choice', options: question?.options ?? null, answer_index: question?.answer_index ?? null, answer_indices: question?.answer_indices ?? null, max_points: question?.points ?? 0 }
          }))
        } else setTeacherResponses([])
        setStudentResponses({})
      } else {
        setMissedExamRequests([]); setProctorFlags([])
        setTeacherResponses([])
        const completed = attemptRows.filter(attempt => attempt.status !== 'in_progress')
        const feedbackRows = await Promise.all(completed.map(async attempt => {
          const [{ data: feedbackData }, { data: reviewData, error: reviewError }] = await Promise.all([
            attempt.status === 'needs_grading' || attempt.status === 'submitted'
              ? client.rpc('get_student_quiz_written_feedback', { target_attempt: attempt.id })
              : Promise.resolve({ data: [], error: null }),
            client.rpc('get_student_quiz_attempt_review', { target_attempt: attempt.id }),
          ])
          if (reviewError && isLatest()) setError(`Apply Supabase SQL step 45 to enable teacher-released answer reviews. ${reviewError.message}`)
          return [attempt.id, (feedbackData ?? []) as StudentResponse[], reviewData as StudentAttemptReview | null] as const
        }))
        if (!isLatest()) return
        setStudentResponses(Object.fromEntries(feedbackRows.map(([id, feedback]) => [id, feedback])))
        setStudentReviews(Object.fromEntries(feedbackRows.filter(([, , review]) => Boolean(review)).map(([id, , review]) => [id, review])) as Record<string, StudentAttemptReview>)
      }
      const studentIds = [...new Set(attemptRows.map(attempt => attempt.student_id))]
      if (canManage) {
        const { data: enrollmentRows, error: enrollmentError } = await client.from('class_enrollments').select('student_id,enrolled_at,requested_at').eq('class_id', classId).eq('status', 'enrolled')
        if (!isLatest()) return
        if (enrollmentError) setError(enrollmentError.message)
        const enrollments = (enrollmentRows ?? []) as StudentEnrollment[]
        const enrolledIds = enrollments.map(row => row.student_id)
        setEnrollmentTimeByStudent(Object.fromEntries(enrollments.map(row => [row.student_id, row.enrolled_at ?? row.requested_at])))
        setEnrolledStudentIds(enrolledIds)
        const profileIds = [...new Set([...enrolledIds, ...studentIds])]
        const { data: profileData, error: profileError } = profileIds.length
          ? await client.from('profiles').select('id,first_name,middle_name,last_name,student_number').in('id', profileIds)
          : { data: [], error: null }
        if (!isLatest()) return
        if (profileError) setError(profileError.message)
        setStudents((profileData ?? []) as StudentProfile[])
      } else { setStudents([]); setEnrolledStudentIds([]); setEnrollmentTimeByStudent({}) }
    } else {
      setQuizzes(quizRows); setAttempts([]); setStudents([]); setMissedExamRequests([]); setProctorFlags([])
      if (canManage) {
        const { data: enrollmentRows, error: enrollmentError } = await client.from('class_enrollments').select('student_id,enrolled_at,requested_at').eq('class_id', classId).eq('status', 'enrolled')
        if (!isLatest()) return
        if (enrollmentError) setError(enrollmentError.message)
        const enrollments = (enrollmentRows ?? []) as StudentEnrollment[]
        setEnrolledStudentIds(enrollments.map(row => row.student_id))
        setEnrollmentTimeByStudent(Object.fromEntries(enrollments.map(row => [row.student_id, row.enrolled_at ?? row.requested_at])))
      } else { setEnrolledStudentIds([]); setEnrollmentTimeByStudent({}) }
    }
    setLoading(false)
    } catch (cause) {
      if (isLatest()) setError(cause instanceof Error ? cause.message : 'Could not load quizzes, exams, and review data.')
    } finally {
      if (isLatest()) setLoading(false)
    }
  }, [canManage, classId, userId, showArchived])
  const refreshAssessments = async () => {
    setRefreshing(true)
    setError('')
    await load()
    setRefreshing(false)
  }
  useEffect(() => {
    void load()
    return () => { loadSequence.current += 1 }
  }, [load])
  useEffect(() => {
    if (!canManage || !supabase) return
    const client = supabase
    let refreshTimer: number | undefined
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => { void load() }, 180)
    }
    const channel = client.channel(`quiz-grading-updates-${classId}-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${userId}` }, payload => {
        const eventKey = (payload.new as { event_key?: string }).event_key ?? ''
        if (!eventKey.startsWith('assessment-submission:')) return
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quizzes', filter: `class_id=eq.${classId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_enrollments', filter: `class_id=eq.${classId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_attempts' }, payload => {
        const quizId = ((payload.new as { quiz_id?: string }).quiz_id ?? (payload.old as { quiz_id?: string }).quiz_id)
        if (quizId && quizIdsForRealtime.current.has(quizId)) scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missed_exam_requests', filter: `class_id=eq.${classId}` }, scheduleRefresh)
      .subscribe()
    return () => { window.clearTimeout(refreshTimer); void client.removeChannel(channel) }
  }, [canManage, classId, load, userId])
  useEffect(() => {
    if (notificationKey === lastNotificationKey.current) return
    lastNotificationKey.current = notificationKey
    if (notificationKey) void load()
  }, [load, notificationKey])
  useEffect(() => {
    const focus = notificationFocus
    if (loading || (focus !== 'quiz-review' && focus !== 'quiz-submission' && focus !== 'assessment-published' && focus !== 'exam-request')) return
    const attemptId = focus === 'quiz-submission' || focus === 'quiz-review' ? new URLSearchParams(location.search).get('attempt') : null
    const targetQuiz = focus === 'assessment-published' || focus === 'quiz-review' ? new URLSearchParams(location.search).get('quiz') : null
    const requestId = focus === 'exam-request' ? new URLSearchParams(location.search).get('request') : null
    if (focus === 'quiz-review' && targetQuiz && notificationArchived && !showArchived) {
      setShowArchived(true)
      return
    }
    if (focus === 'exam-request' && requestId && notificationArchived && !showArchived) {
      setShowArchived(true)
      return
    }
    if (targetQuiz && !quizzes.some(quiz => quiz.id === targetQuiz)) return
    const targetId = requestId ? `quiz-missed-request-${requestId}` : attemptId ? `quiz-attempt-${attemptId}` : targetQuiz ? `quiz-${targetQuiz}` : 'quizzes-panel'
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId) ?? document.getElementById('quizzes-panel')
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [loading, location.search, notificationArchived, notificationFocus, quizzes, showArchived])
  useEffect(() => {
    if (loading || !notificationResumeAttempt) return
    const target = new URLSearchParams(location.search).get('quiz')
    const frame = window.requestAnimationFrame(() => {
      const resumeButton = document.getElementById(`quiz-resume-attempt-${notificationResumeAttempt}`)
      const destination = resumeButton ?? document.getElementById(target ? `quiz-${target}` : 'quizzes-panel') ?? document.getElementById('quizzes-panel')
      destination?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      resumeButton?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [loading, location.search, notificationResumeAttempt])
  useEffect(() => { if (notificationQuiz || notificationResumeAttempt) setAssessmentSearch('') }, [notificationQuiz, notificationResumeAttempt])
  useEffect(() => () => { proctorStream?.getTracks().forEach(track => track.stop()) }, [proctorStream])
  useEffect(() => {
    if (!activeAttempt || canManage) return
    const pauseOnHide = () => {
      if (document.visibilityState !== 'hidden') return
      setFocusLossCount(count => count + 1)
      setScreenPaused(true)
    }
    document.addEventListener('visibilitychange', pauseOnHide)
    return () => document.removeEventListener('visibilitychange', pauseOnHide)
  }, [activeAttempt?.id, canManage])
  useEffect(() => {
    if (!activeAttempt || canManage) return
    const isQuestionText = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false
      if (target.closest('input, textarea, [contenteditable="true"]')) return false
      return Boolean(target.closest('.quiz-question'))
    }
    const blockQuestionCopy = (event: Event) => {
      if (isQuestionText(event.target)) event.preventDefault()
    }
    const blockCopyShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && ['c', 'x'].includes(event.key.toLowerCase()) && isQuestionText(event.target)) event.preventDefault()
    }
    document.addEventListener('copy', blockQuestionCopy, true)
    document.addEventListener('cut', blockQuestionCopy, true)
    document.addEventListener('contextmenu', blockQuestionCopy, true)
    document.addEventListener('selectstart', blockQuestionCopy, true)
    document.addEventListener('keydown', blockCopyShortcut, true)
    return () => {
      document.removeEventListener('copy', blockQuestionCopy, true)
      document.removeEventListener('cut', blockQuestionCopy, true)
      document.removeEventListener('contextmenu', blockQuestionCopy, true)
      document.removeEventListener('selectstart', blockQuestionCopy, true)
      document.removeEventListener('keydown', blockCopyShortcut, true)
    }
  }, [activeAttempt?.id, canManage])
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  useEffect(() => {
    if (!submitReviewOpen) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) setSubmitReviewOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [submitReviewOpen, busy])
  useEffect(() => () => {
    for (const timer of saveTimers.current.values()) window.clearTimeout(timer)
    saveTimers.current.clear()
    const attemptId = activeAttempt?.id
    if (!attemptId || !supabase) return
    const client = supabase
    for (const [questionId, answer] of dirtyAnswers.current.entries()) {
      const queued = saveQueues.current.get(questionId) ?? Promise.resolve()
      void queued.catch(() => undefined).then(() => answer.selected_indices !== undefined
        ? client.rpc('save_quiz_attempt_multi_answer', { target_attempt: attemptId, target_question: questionId, selected_choices: answer.selected_indices })
        : client.rpc('save_quiz_attempt_answer', { target_attempt: attemptId, target_question: questionId, selected_choice: answer.selected_index ?? null, written_response: answer.response_text ?? null }))
    }
  }, [activeAttempt?.id])

  const addQuestion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const prompt = String(form.get('prompt') ?? '').trim()
    const type = String(form.get('question_type') ?? 'multiple_choice') as 'multiple_choice' | 'multiple_select' | 'true_false' | 'short_answer' | 'numeric'
    const choices = String(form.get('options') ?? '').split('\n').map(value => value.trim()).filter(Boolean)
    const hasDuplicateChoices = new Set(choices.map(choice => choice.toLocaleLowerCase())).size !== choices.length
    const correctIndices = form.getAll('correct_choice').map(value => Number(value))
    const answerIndex = Number(form.get(type === 'true_false' ? 'true_false_answer' : 'answer_index'))
    const options = type === 'multiple_choice' || type === 'multiple_select' ? choices : type === 'true_false' ? ['True', 'False'] : null
    const expectedResponse = String(form.get('expected_response') ?? '').trim()
    const autoGradeExact = type === 'short_answer' && form.get('auto_grade_exact') === 'on'
    const numericTolerance = Number(form.get('numeric_tolerance') ?? 0)
    const numericExpected = Number(expectedResponse)
    const points = Number(form.get('points'))
    if (!prompt || ((type === 'multiple_choice' || type === 'multiple_select') && (choices.length < 2 || choices.length > 6 || hasDuplicateChoices)) || (type === 'multiple_choice' && (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= choices.length)) || (type === 'multiple_select' && (!correctIndices.length || new Set(correctIndices).size !== correctIndices.length || correctIndices.some(index => !Number.isInteger(index) || index < 0 || index >= choices.length))) || (type === 'true_false' && ![0, 1].includes(answerIndex)) || (type === 'numeric' && (!expectedResponse || !Number.isFinite(numericExpected) || !Number.isFinite(numericTolerance) || numericTolerance < 0)) || (autoGradeExact && !expectedResponse) || !Number.isFinite(points) || points <= 0) { setError(hasDuplicateChoices ? 'Each choice must be unique. Remove repeated choices, then save the question again.' : 'Check the question, answer key, tolerance, and points. Choice questions need 2 to 6 choices; multiple-select needs at least one correct choice; numeric tolerance cannot be negative.'); return }
    setBusy(true); setError(''); setNotice('')
    const questionValues = { topic_id: String(form.get('topic_id') ?? '') || null, question_type: type, prompt, options, answer_index: type === 'multiple_choice' || type === 'true_false' ? answerIndex : null, answer_indices: type === 'multiple_select' ? correctIndices : null, numeric_tolerance: type === 'numeric' ? numericTolerance : 0, explanation: String(form.get('explanation') ?? '').trim(), expected_response: expectedResponse, auto_grade_exact: autoGradeExact, points }
    try {
      let insertError: { message: string } | null = null
      if (editingQuestionId) {
        const { data, error: updateError } = await supabase.from('question_bank').update(questionValues).eq('id', editingQuestionId).eq('class_id', classId).eq('author_id', userId).select('id').maybeSingle()
        insertError = updateError ?? (!data ? { message: 'This question could not be updated. Check that you created it and that it is not locked by a published assessment.' } : null)
      } else {
        const { error } = await supabase.from('question_bank').insert({ ...questionValues, class_id: classId, author_id: userId })
        insertError = error
      }
      if (insertError) setError(insertError.message.includes('published assessment') || insertError.message.includes('attempt history') ? 'This question is locked because it is used by a published assessment or has student attempts. Create a new question to preserve those records.' : insertError.message)
      else { formElement.reset(); setEditingQuestionId(null); setQuestionType('multiple_choice'); setMultipleChoiceAnswerIndex(0); setTrueFalseAnswerIndex(0); setChoiceText(''); setCorrectChoiceIndices([]); setNotice(editingQuestionId ? 'Question updated in this class question bank.' : 'Question saved to this class question bank.'); setQuestionModalOpen(false); await load() }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this question.')
    } finally { setBusy(false) }
  }

  const editQuestion = (question: Question) => {
    setError(''); setNotice(''); setEditingQuestionId(question.id)
    setQuestionType(question.question_type)
    setMultipleChoiceAnswerIndex(question.question_type === 'multiple_choice' ? question.answer_index ?? 0 : 0)
    setTrueFalseAnswerIndex(question.question_type === 'true_false' ? question.answer_index ?? 0 : 0)
    const choices = question.options ?? []
    setChoiceText(choices.join('\n'))
    setCorrectChoiceIndices(question.answer_indices ?? [])
    setQuestionModalOpen(true)
    window.requestAnimationFrame(() => {
      const form = questionFormRef.current
      if (!form) return
      const setValue = (name: string, value: string) => {
        const control = form.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null
        if (control) control.value = value
      }
      setValue('topic_id', question.topic_id ?? '')
      setValue('points', String(question.points))
      setValue('prompt', question.prompt)
      setValue('explanation', question.explanation ?? '')
      setValue('expected_response', question.expected_response ?? '')
      setValue('numeric_tolerance', String(question.numeric_tolerance ?? 0))
      const autoGrade = form.querySelector('[name="auto_grade_exact"]') as HTMLInputElement | null
      if (autoGrade) autoGrade.checked = question.auto_grade_exact
      syncQuestionDraftPreview(form)
    })
  }

  const editDraft = async (quiz: Quiz) => {
    if (!supabase || quiz.published_at) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: loadError } = await supabase.from('quiz_questions')
        .select('question_id,position').eq('quiz_id', quiz.id).order('position')
      if (loadError) { setError('This assessment draft could not be opened. Refresh the draft list and try again.'); return }
      const form = quizFormRef.current
      if (!form) { setError('The draft editor is not available.'); return }
      const setValue = (name: string, value: string) => {
        const control = form.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null
        if (control) control.value = value
      }
      setValue('activity_type', quiz.activity_type)
      setValue('title', quiz.title)
      setValue('topic_id', quiz.topic_id ?? '')
      setValue('opens_at', localDateTime(new Date(quiz.opens_at)))
      setValue('closes_at', localDateTime(new Date(quiz.closes_at)))
      syncAssessmentCloseMinimum()
      setValue('time_limit_minutes', String(quiz.time_limit_minutes))
      setValue('attempts_allowed', String(quiz.attempts_allowed))
      setValue('instructions', quiz.instructions)
      const shuffle = form.querySelector('[name="shuffle_questions"]') as HTMLInputElement | null
      if (shuffle) shuffle.checked = quiz.shuffle_questions
      setSelectedQuestions((data ?? []).map(row => row.question_id))
      setEditingDraftId(quiz.id)
      setAssessmentPreview(null)
      setQuizModalOpen(true)
    } catch {
      setError('This assessment draft could not be opened. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const discardDraft = async (quiz: Quiz) => {
    if (!supabase || quiz.published_at) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: deleteError } = await supabase.from('quizzes').delete().eq('id', quiz.id).is('published_at', null).select('id').maybeSingle()
      if (deleteError) setError(deleteError.code === '42501'
        ? 'Your teacher access changed. Refresh the page, then try again.'
        : 'This draft could not be discarded. Check your connection and try again.')
      else if (!data) { setDraftToDiscard(null); setNotice('This draft was already changed in another tab. The list has been refreshed.'); await load() }
      else { setDraftToDiscard(null); if (editingDraftId === quiz.id) { setEditingDraftId(null); quizFormRef.current?.reset(); setSelectedQuestions([]) }; setNotice('Draft discarded.'); await load() }
    } catch {
      setError('This draft could not be discarded. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const cancelDraftEdit = () => { setEditingDraftId(null); quizFormRef.current?.reset(); setSelectedQuestions([]); setQuizModalOpen(false); setNotice('Draft editing canceled.') }

  const createQuiz = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const publishNow = submitter?.value !== 'draft'
    const title = String(form.get('title') ?? '').trim()
    const opensAt = new Date(String(form.get('opens_at') ?? ''))
    const closesAt = new Date(String(form.get('closes_at') ?? ''))
    if (!title || selectedQuestions.length === 0 || !Number.isFinite(opensAt.getTime()) || !Number.isFinite(closesAt.getTime()) || closesAt <= opensAt) { setError('Add a title, select at least one question, and set a closing time after the opening time.'); return }
    setBusy(true); setError(''); setNotice('')
    let draftId: string | null = null
    try {
      const { data, error: quizError } = await supabase.rpc('save_quiz_draft', {
        target_quiz: editingDraftId, target_class: classId,
        target_activity: String(form.get('activity_type') ?? 'quiz'), target_title: title,
        target_instructions: String(form.get('instructions') ?? ''),
        target_topic: String(form.get('topic_id') ?? '') || null,
        target_period: null,
        target_opens: opensAt.toISOString(), target_closes: closesAt.toISOString(),
        target_time_limit: Number(form.get('time_limit_minutes')),
        target_attempts: Number(form.get('attempts_allowed')),
        target_shuffle: form.get('shuffle_questions') === 'on',
        selected_question_ids: selectedQuestions,
      })
      if (quizError || !data) {
        setError(quizError?.code === '42501'
          ? 'Your teacher access changed. Refresh the page, then try again.'
          : 'The assessment draft could not be saved. Check your connection and try again.')
        return
      }
      draftId = data as string
      if (!publishNow) {
        formElement.reset(); setSelectedQuestions([]); setEditingDraftId(null); setNotice(editingDraftId ? 'Draft updated.' : 'Draft saved. You can edit or publish it from the draft list.'); setQuizModalOpen(false); await load(); return
      }
      const { data: published, error: publishError } = await supabase.from('quizzes').update({ published_at: new Date().toISOString() }).eq('id', draftId).is('published_at', null).select('id').maybeSingle()
      if (publishError) { setEditingDraftId(draftId); setError(publishError.code === '42501' ? 'Draft saved, but your teacher access changed before it could be published. Refresh the page and retry.' : 'Draft saved, but it could not be published. Check your connection and try again.') }
      else if (!published) { setEditingDraftId(draftId); setError('Draft saved, but it was already changed in another tab. Refresh the list and review the draft.') }
      else { formElement.reset(); setSelectedQuestions([]); setEditingDraftId(null); setNotice('Quiz published.'); setQuizModalOpen(false); await load() }
    } catch {
      if (draftId) setEditingDraftId(draftId)
      setError(draftId ? 'Draft saved, but publishing did not finish. Check your connection, then review the draft list.' : 'The assessment draft could not be saved. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const beginAttempt = async (quiz: Quiz, existing?: Attempt) => {
    if (!supabase) return
    setSubmitReviewOpen(false)
    setScreenPaused(false)
    if (!existing) setFocusLossCount(0)
    setBusy(true); setError(''); setNotice(''); setResult(null); setAnswers({}); setTextAnswers({})
    let mediaStream: MediaStream
    try {
      // Request media immediately from the Start/Resume click. Some mobile browsers
      // are more likely to deny or delay permission after an awaited network request.
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot provide camera and microphone access. Open Quorvia over HTTPS in a supported browser.')
      mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true })
    } catch (cause) {
      setBusy(false)
      setError(`Camera and microphone access is required for this monitored assessment. ${explainMediaAccessError(cause)}`)
      return
    }
    let keepStream = false
    try {
      const { error: proctoringSetupError } = await supabase.from('quiz_proctor_signals').select('id').limit(1)
      if (proctoringSetupError) {
        setError(`Live exam monitoring is not configured yet. Apply Supabase SQL step 41, then retry. ${proctoringSetupError.message}`)
        return
      }
      let attempt = existing
      if (!attempt) {
        const { data, error: startError } = await supabase.rpc('start_quiz_attempt', { target_quiz: quiz.id })
        if (startError) { setError(startError.message); return }
        const startData = data as { attempt_id: string; ends_at: string; attempt_number: number; max_score: number }
        attempt = { id: startData.attempt_id, quiz_id: quiz.id, student_id: userId, attempt_number: startData.attempt_number, status: 'in_progress', started_at: new Date().toISOString(), ends_at: startData.ends_at, submitted_at: null, score: null, max_score: Number(startData.max_score), time_expired: false, proctor_flag_count: 0, proctor_locked_at: null, proctor_remaining_seconds: null }
      }
      if (attempt.proctor_locked_at) { setProctorLocked(true); setLockoutDismissed(false); setError('This attempt is locked. Enter the one-time code from your teacher to continue.'); return }
      if (Date.now() >= new Date(attempt.ends_at).getTime()) {
        await load()
        setNotice('This attempt has expired. Your saved answers have been finalized.')
        return
      }
      const { data: questionData, error: questionsError } = await supabase.rpc('get_quiz_attempt_questions', { target_attempt: attempt.id })
      if (questionsError) { setError(questionsError.message); await load(); return }
      for (const timer of saveTimers.current.values()) window.clearTimeout(timer)
      saveTimers.current.clear(); dirtyAnswers.current.clear(); setSaveStates({})
      const restored = (questionData ?? []) as SafeQuestion[]
      setProctorStream(mediaStream); keepStream = true
      setActiveQuiz(quiz.id); setActiveAttempt(attempt); setProctorLocked(false); setLockoutDismissed(false); setSafeQuestions(restored)
      setAnswers(Object.fromEntries(restored.filter(question => question.selected_index !== null).map(question => [question.question_id, question.selected_index as number])))
      setMultiAnswers(Object.fromEntries(restored.filter(question => question.selected_indices?.length).map(question => [question.question_id, question.selected_indices as number[]])))
      setTextAnswers(Object.fromEntries(restored.filter(question => question.response_text).map(question => [question.question_id, question.response_text as string])))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the assessment. Please try again.')
    } finally {
      if (!keepStream) mediaStream.getTracks().forEach(track => track.stop())
      setBusy(false)
    }
  }

  const queueAnswerSave = (questionId: string, selectedIndex: number | null, responseText: string | null, selectedIndices?: number[]) => {
    if (!supabase || !activeAttempt || proctorLocked) return
    const client = supabase
    const version = ++saveVersion.current
    dirtyAnswers.current.set(questionId, { version, selected_index: selectedIndex ?? undefined, selected_indices: selectedIndices, response_text: responseText ?? undefined })
    setSaveStates(previous => ({ ...previous, [questionId]: 'saving' }))
    const oldTimer = saveTimers.current.get(questionId)
    if (oldTimer) window.clearTimeout(oldTimer)
    const timer = window.setTimeout(async () => {
      const previous = saveQueues.current.get(questionId) ?? Promise.resolve()
      const request = previous.catch(() => undefined).then(() => selectedIndices !== undefined
        ? client.rpc('save_quiz_attempt_multi_answer', { target_attempt: activeAttempt.id, target_question: questionId, selected_choices: selectedIndices })
        : client.rpc('save_quiz_attempt_answer', { target_attempt: activeAttempt.id, target_question: questionId, selected_choice: selectedIndex, written_response: responseText }))
      saveQueues.current.set(questionId, request)
      let saveError: { message: string; code?: string } | null = null
      try {
        const result = await request as { error: { message: string; code?: string } | null }
        saveError = result.error
      } catch {
        saveError = { message: 'network', code: 'NETWORK' }
      }
      if (saveQueues.current.get(questionId) === request) saveQueues.current.delete(questionId)
      if (saveError) {
        setSaveStates(previous => ({ ...previous, [questionId]: 'error' }))
        setError(saveError.code === '42501'
          ? 'Your answer was not saved. This attempt is no longer available; refresh the assessment list.'
          : saveError.code === 'NETWORK' || !navigator.onLine
            ? 'Your latest answer is not saved yet. Keep this page open and retry when your connection returns.'
            : 'Your latest answer is not saved yet. Keep this page open and try again.')
        return
      }
      if (dirtyAnswers.current.get(questionId)?.version === version) {
        dirtyAnswers.current.delete(questionId)
        setSaveStates(previous => ({ ...previous, [questionId]: 'saved' }))
        if (dirtyAnswers.current.size === 0) setError(current => current.startsWith('Your latest answer is not saved yet.') ? '' : current)
      }
    }, 550)
    saveTimers.current.set(questionId, timer)
  }

  const retryPendingAnswers = () => {
    if (!navigator.onLine) {
      setError('You are offline. Your latest answers are still on this screen and will retry when the connection returns.')
      return
    }
    for (const [questionId, answer] of dirtyAnswers.current.entries()) {
      queueAnswerSave(questionId, answer.selected_index ?? null, answer.response_text ?? null, answer.selected_indices)
    }
  }

  useEffect(() => {
    if (!activeAttempt || canManage) return
    window.addEventListener('online', retryPendingAnswers)
    return () => window.removeEventListener('online', retryPendingAnswers)
  }, [activeAttempt?.id, canManage])

  const submitAttempt = async () => {
    if (!supabase || !activeAttempt || proctorLocked) return
    setSubmitReviewOpen(false)
    const client = supabase
    setBusy(true); setError('')
    try {
    if (dirtyAnswers.current.size) {
      for (const timer of saveTimers.current.values()) window.clearTimeout(timer)
      saveTimers.current.clear()
      const pending = [...dirtyAnswers.current.entries()]
      await Promise.all(pending.map(([questionId]) => saveQueues.current.get(questionId)?.catch(() => undefined)))
      const saved = await Promise.all(pending.map(async ([questionId, answer]) => {
        const saveResult = answer.selected_indices !== undefined
          ? await client.rpc('save_quiz_attempt_multi_answer', { target_attempt: activeAttempt.id, target_question: questionId, selected_choices: answer.selected_indices })
          : await client.rpc('save_quiz_attempt_answer', { target_attempt: activeAttempt.id, target_question: questionId, selected_choice: answer.selected_index ?? null, written_response: answer.response_text ?? null })
        const { error: saveError } = saveResult
        return { questionId, version: answer.version, error: saveError }
      }))
      const failedSave = saved.find(item => item.error)
      if (failedSave?.error) {
        setError(failedSave.error.code === '42501'
          ? 'One or more answers could not be saved because this attempt is no longer available. Your attempt was not submitted.'
          : 'One or more answers could not be saved. Your attempt was not submitted; check your connection and retry.')
        setSaveStates(previous => ({ ...previous, [failedSave.questionId]: 'error' }))
        return
      }
      for (const item of saved) if (dirtyAnswers.current.get(item.questionId)?.version === item.version) dirtyAnswers.current.delete(item.questionId)
      setSaveStates(previous => Object.fromEntries(Object.entries(previous).map(([id, state]) => [id, dirtyAnswers.current.has(id) ? state : 'saved'])))
    }
    const { data, error: submitError } = await client.rpc('submit_quiz_attempt', { target_attempt: activeAttempt.id, submitted_answers: [] })
    if (submitError) {
      setError(submitError.code === '42501'
        ? 'Your attempt could not be submitted because your class access changed. Your saved answers are preserved; contact your teacher.'
        : submitError.code === '23514'
          ? 'This attempt is already submitted or no longer active. Refresh the assessment list to see its status.'
          : 'Your attempt was not submitted. Your saved answers are preserved; check your connection and retry.')
      return
    }
    for (const timer of saveTimers.current.values()) window.clearTimeout(timer)
    saveTimers.current.clear(); dirtyAnswers.current.clear()
    setResult(data as SubmitResult); setProctorStream(null); setActiveAttempt(null); setActiveQuiz(''); setSafeQuestions([]); setSaveStates({}); setScreenPaused(false); await load()
    } catch {
      setError('Your attempt could not be submitted. Your saved answers are preserved; check your connection and retry.')
    } finally { setBusy(false) }
  }

  const onProctorFlag = useCallback((attemptId: string, count: number, locked: boolean) => {
    const lockedAt = locked ? new Date().toISOString() : null
    setAttempts(current => current.map(attempt => attempt.id === attemptId ? {
      ...attempt, proctor_flag_count: count, proctor_locked_at: locked ? lockedAt : attempt.proctor_locked_at,
      proctor_remaining_seconds: locked ? Math.max(0, Math.ceil((new Date(attempt.ends_at).getTime() - Date.now()) / 1000)) : attempt.proctor_remaining_seconds,
      ends_at: locked ? '9999-12-31T23:59:59.000Z' : attempt.ends_at,
    } : attempt))
    setActiveAttempt(current => current?.id === attemptId ? {
      ...current, proctor_flag_count: count, proctor_locked_at: locked ? lockedAt : current.proctor_locked_at,
      proctor_remaining_seconds: locked ? Math.max(0, Math.ceil((new Date(current.ends_at).getTime() - Date.now()) / 1000)) : current.proctor_remaining_seconds,
      ends_at: locked ? '9999-12-31T23:59:59.000Z' : current.ends_at,
    } : current)
    if (locked) { setProctorLocked(true); setLockoutDismissed(false); setResumeCode('') }
  }, [])

  const continueLockedAttempt = async (quiz: Quiz, attempt: Attempt) => {
    if (!supabase || resumeCode.length !== 10 || resumeCodeBusyRef.current) return
    resumeCodeBusyRef.current = true
    setResumeCodeBusy(true); setError(''); setNotice('')
    try {
      const { data, error: redeemError } = await supabase.rpc('redeem_quiz_access_code', { target_code: resumeCode, expected_attempt: attempt.id })
      if (redeemError) {
        setError(redeemError.code === '22023'
          ? 'That code is for a different assessment or is not in the required format. It has not been used; check the code with your teacher.'
          : redeemError.code === '23514'
            ? 'This attempt is no longer locked and cannot use a continuation code. Refresh the assessment list.'
            : 'That code could not be accepted. It may be expired, used, for another account, or your class access may have changed. Ask your teacher for help.')
        return
      }
      const redeemed = data as { attempt_id?: string; ends_at?: string }
      if (redeemed.attempt_id !== attempt.id || !redeemed.ends_at) { setError('This code is for a different exam attempt. Use the code for the locked assessment.'); return }
      const resumed: Attempt = { ...attempt, proctor_locked_at: null, proctor_remaining_seconds: null, ends_at: redeemed.ends_at }
      setResumeCode(''); setProctorLocked(false); setLockoutDismissed(false); setScreenPaused(false)
      setAttempts(current => current.map(item => item.id === attempt.id ? resumed : item))
      if (activeAttempt?.id === attempt.id) {
        setActiveAttempt(resumed)
        setNotice('Your teacher approved your continuation. Your saved answers are still here.')
      } else await beginAttempt(quiz, resumed)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not verify the teacher code. Please try again.')
    } finally { resumeCodeBusyRef.current = false; setResumeCodeBusy(false) }
  }

  const issueAccessCode = async (kind: 'request' | 'attempt', id: string) => {
    if (!supabase || busyRef.current) return
    // Claim the action synchronously so rapid taps cannot mint two codes and
    // invalidate the first one before the teacher has shared it.
    busyRef.current = true
    setCopiedAccessCodeKey('')
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: issueError } = await supabase.rpc('issue_quiz_access_code', {
        target_request: kind === 'request' ? id : null,
        target_attempt: kind === 'attempt' ? id : null,
      })
      if (issueError) {
        setError(issueError.code === '42501'
          ? 'Only the assigned teacher can issue a code for this student and class.'
          : issueError.code === '23514'
            ? 'This request or attempt is no longer waiting for a code. Refresh the list and try again.'
            : 'The one-time code could not be issued. Check your connection and retry.')
        return
      }
      const issued = data as { code?: string; expires_at?: string }
      if (!issued.code) { setError('The one-time code could not be generated. Please try again.'); return }
      const codeKey = `${kind}:${id}`
      setIssuedAccessCodes(current => ({ ...current, [codeKey]: { code: issued.code as string, expiresAt: issued.expires_at ?? new Date(Date.now() + 30 * 60_000).toISOString() } }))
      setNotice('Code generated. Give it only to the student shown; it expires in 30 minutes and can be used once.')
      await load()
    } catch {
      setError('The one-time code could not be issued. Check your connection and retry.')
    } finally { busyRef.current = false; setBusy(false) }
  }

  const copyAccessCode = async (key: string, code: string) => {
    if (!navigator.clipboard?.writeText) { setError('Clipboard access is unavailable. Press and hold the code to copy it.'); return }
    try {
      await navigator.clipboard.writeText(code)
      setCopiedAccessCodeKey(key)
      setNotice('Code copied. Share it privately with the student shown.')
      setError('')
    } catch {
      setError('Could not copy the code. Press and hold the code text to copy it manually.')
    }
  }

  const declineExamRequest = async (requestId: string) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: declineError } = await supabase.rpc('review_missed_exam_request', { target_request: requestId, approve: false })
      if (declineError) setError(declineError.code === '42501'
        ? 'This request is no longer available or is assigned to another teacher. Refresh the list.'
        : 'The exam request could not be declined. Check your connection and try again.')
      else { setNotice('Exam request declined. The student was notified.'); await load() }
    } catch {
      setError('The exam request could not be declined. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const expiryHandled = useRef('')
  useEffect(() => {
    if (!activeAttempt || remainingSeconds > 0 || busy || expiryHandled.current === activeAttempt.id) return
    expiryHandled.current = activeAttempt.id
    void submitAttempt()
  }, [activeAttempt, busy, remainingSeconds])

  const deleteQuestion = async (question: Question) => {
    if (!supabase) return
    setBusy(true); setError('')
    const { error: deleteError } = await supabase.from('question_bank').delete().eq('id', question.id)
    setBusy(false)
    if (deleteError) setError(deleteError.message); else { setNotice('Question removed from the bank.'); await load() }
  }

  const duplicateQuestion = async (question: Question) => {
    if (!supabase || !canManage) return
    setBusy(true); setError(''); setNotice('')
    const { error: duplicateError } = await supabase.from('question_bank').insert({
      class_id: classId,
      topic_id: question.topic_id,
      author_id: userId,
      question_type: question.question_type,
      prompt: question.prompt,
      options: question.options,
      answer_index: question.answer_index,
      answer_indices: question.answer_indices,
      explanation: question.explanation,
      expected_response: question.expected_response,
      numeric_tolerance: question.numeric_tolerance,
      auto_grade_exact: question.auto_grade_exact,
      points: question.points,
    })
    setBusy(false)
    if (duplicateError) setError(duplicateError.message)
    else { setNotice('Question duplicated. Edit the new copy before using it in an assessment.'); await load() }
  }

  const openCopyToClass = async (question: Question) => {
    if (!supabase || !canManage) return
    setBusy(true); setError(''); setNotice('')
    const { data, error: classesError } = await supabase.from('classes').select('id,name,section')
      .eq('teacher_id', userId).neq('id', classId).order('name')
    setBusy(false)
    if (classesError) setError(classesError.message)
    else if (!data?.length) setNotice('Create another class before copying questions across classes.')
    else {
      setCopyQuestion(question)
      setCopyTargets(data as TeacherClass[])
      setCopyTargetId(data[0].id)
    }
  }

  const copyQuestionToClass = async () => {
    if (!supabase || !canManage || !copyQuestion || !copyTargetId) return
    setBusy(true); setError(''); setNotice('')
    const { error: copyError } = await supabase.from('question_bank').insert({
      class_id: copyTargetId,
      topic_id: null,
      author_id: userId,
      question_type: copyQuestion.question_type,
      prompt: copyQuestion.prompt,
      options: copyQuestion.options,
      answer_index: copyQuestion.answer_index,
      answer_indices: copyQuestion.answer_indices,
      explanation: copyQuestion.explanation,
      expected_response: copyQuestion.expected_response,
      numeric_tolerance: copyQuestion.numeric_tolerance,
      auto_grade_exact: copyQuestion.auto_grade_exact,
      points: copyQuestion.points,
    })
    setBusy(false)
    if (copyError) setError(copyError.message)
    else {
      const target = copyTargets.find(item => item.id === copyTargetId)
      setCopyQuestion(null); setCopyTargets([]); setCopyTargetId('')
      setNotice(`Question copied to ${target?.name ?? 'the selected class'} as a general topic. Open that class to edit it or assign a topic.`)
    }
  }

  const publishDraft = async (quiz: Quiz) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { count, error: questionsError } = await supabase.from('quiz_questions').select('question_id', { count: 'exact', head: true }).eq('quiz_id', quiz.id)
      if (questionsError || !count) { setError(questionsError ? 'Could not verify the questions for this assessment. Check your connection and try again.' : 'Add at least one question before publishing this draft.'); return }
      const { data, error: publishError } = await supabase.from('quizzes').update({ published_at: new Date().toISOString() }).eq('id', quiz.id).is('published_at', null).select('id').maybeSingle()
      if (publishError) setError(publishError.code === '42501'
        ? 'Your teacher access changed. Refresh the page, then try again.'
        : 'This assessment could not be published. Check your connection and try again.')
      else if (!data) { setNotice('This draft was already changed in another tab. The list has been refreshed.'); await load() }
      else { setNotice('Assessment published. Its settings and question order are now locked.'); await load() }
    } catch {
      setError('This assessment could not be published. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const setQuizArchived = async (quiz: Quiz) => {
    if (!supabase || !canManage) return
    const closing = !quiz.archived_at
    setBusy(true); setError(''); setNotice('')
    try {
      const update = supabase.from('quizzes').update({ archived_at: closing ? new Date().toISOString() : null }).eq('id', quiz.id).not('published_at', 'is', null)
      const { data, error: archiveError } = quiz.archived_at
        ? await update.eq('archived_at', quiz.archived_at).select('id').maybeSingle()
        : await update.is('archived_at', null).select('id').maybeSingle()
      setQuizConfirmation(null)
      if (archiveError) setError(archiveError.code === '42501'
        ? 'Your teacher access changed. Refresh the page, then try again.'
        : 'This assessment status could not be changed. Check your connection and try again.')
      else if (!data) { setNotice('This assessment was already changed in another tab. The list has been refreshed.'); await load() }
      else { setNotice(closing ? 'Assessment closed. Existing attempts and results are retained.' : 'Assessment reopened for new attempts.'); await load() }
    } catch {
      setQuizConfirmation(null)
      setError('This assessment status could not be changed. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const setQuizResultsReleased = async (quiz: Quiz) => {
    if (!supabase || !canManage) return
    const releasing = !quiz.results_released_at
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: releaseError } = await supabase.rpc('set_quiz_results_released', { target_quiz: quiz.id, release_results: releasing })
      setQuizConfirmation(null)
      if (releaseError) setError(releaseError.code === 'PGRST202' || releaseError.code === '42883'
        ? 'Answer review controls are not set up yet. Apply Supabase SQL step 45, then try again.'
        : releaseError.code === '42501'
          ? 'Only the assigned teacher can change answer-review access.'
          : releaseError.code === '23514'
            ? 'Answer reviews cannot be released yet. Confirm at least one attempt is submitted and all written responses are graded.'
            : 'Answer-review access could not be changed. Check your connection and try again.')
      else { setNotice(releasing ? 'Answer reviews are available to students with completed attempts.' : 'Answer reviews are hidden from students.'); await load() }
    } catch {
      setQuizConfirmation(null)
      setError('Answer-review access could not be changed. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const gradeResponse = async (event: FormEvent<HTMLFormElement>, response: TeacherResponse) => {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const score = Number(form.get('score'))
    if (!Number.isFinite(score) || score < 0 || score > response.max_points) { setError(`Score must be between zero and ${response.max_points}.`); return }
    setBusy(true); setError('')
    try {
      const { error: gradeError } = await supabase.rpc('grade_quiz_written_response', { target_answer: response.id, awarded_score: score, teacher_feedback: String(form.get('feedback') ?? '') })
      if (gradeError) setError(gradeError.code === '42501'
        ? 'You are no longer authorized to grade this response. Refresh the class and try again.'
        : gradeError.code === '22023'
          ? 'This response is no longer available. Refresh the grading list.'
          : gradeError.code === '23514'
            ? 'The score or feedback is outside the allowed limits. Review the form and try again.'
            : 'The response could not be graded. Check your connection and try again.')
      else { setNotice('Written response graded.'); await load() }
    } catch {
      setError('The response could not be graded. Your entered score and feedback are still here; check your connection and retry.')
    } finally { setBusy(false) }
  }

  const toggleQuestion = (id: string) => setSelectedQuestions(previous => previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id])
  const moveSelectedQuestion = (id: string, direction: -1 | 1) => setSelectedQuestions(previous => {
    const index = previous.indexOf(id)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= previous.length) return previous
    const next = [...previous]
    ;[next[index], next[nextIndex]] = [next[nextIndex], next[index]]
    return next
  })
  const topicName = (id: string | null) => topics.find(topic => topic.id === id)?.name ?? 'General'
  const questionTypeLabel = (question: Question) => question.question_type === 'short_answer' ? 'Written response'
    : question.question_type === 'true_false' ? 'True or false'
      : question.question_type === 'multiple_select' ? `Multiple select · ${question.options?.length ?? 0} choices` : question.question_type === 'numeric' ? `Numeric response · tolerance ${question.numeric_tolerance}`
        : `${question.options?.length ?? 0} choices`
  const studentName = (id: string) => { const student = students.find(row => row.id === id); return student ? [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ') : 'Student' }
  const attemptsForQuiz = (quizId: string) => attempts.filter(attempt => attempt.quiz_id === quizId).sort((a, b) => b.attempt_number - a.attempt_number)
  const renderObjectiveReview = (response: TeacherResponse) => {
    const selected = response.selected_indices ?? (response.selected_index === null ? [] : [response.selected_index])
    const correct = response.answer_indices ?? (response.answer_index === null ? [] : [response.answer_index])
    const choiceLabel = (index: number) => response.options?.[index] ?? `Choice ${index + 1}`
    return <article className="quiz-objective-review" key={response.id}><strong>{response.prompt}<span>{response.points_awarded ?? 0} / {response.max_points} pts</span></strong><p>Student answer: {selected.length ? selected.map(choiceLabel).join(', ') : 'No answer recorded'}</p><small className={response.is_correct ? 'is-correct' : 'is-incorrect'}>{response.is_correct ? 'Correct' : 'Incorrect'} · Correct answer: {correct.length ? correct.map(choiceLabel).join(', ') : 'Not available'}</small></article>
  }
  const renderNumericReview = (response: TeacherResponse) => <article className="quiz-objective-review" key={response.id}><strong>{response.prompt}<span>{response.points_awarded ?? 0} / {response.max_points} pts</span></strong><p>Student answer: {response.response_text || 'No answer recorded'}</p><small className={response.is_correct ? 'is-correct' : 'is-incorrect'}>{response.is_correct ? 'Correct' : 'Incorrect'} · Accepted answer: {response.expected_response}{response.is_correct === false ? ' (outside the allowed tolerance)' : ''}</small></article>
  const renderReleasedReview = (attemptId: string) => {
    const review = studentReviews[attemptId]
    if (!review) return null
    if (!review.released) return <small className="quiz-review-release-note">Answer review has not been released by your teacher yet.</small>
    return <section className="quiz-student-answer-review"><h4>Answer review released</h4>{review.questions.map(question => {
      const selected = question.student_selected_indices ?? (question.student_selected_index === null ? [] : [question.student_selected_index])
      const correct = question.correct_indices ?? []
      const label = (index: number) => question.options?.[index] ?? `Choice ${index + 1}`
      return <article className="quiz-objective-review" key={question.question_id}><strong>{question.prompt}<span>{question.points_awarded ?? 0} / {question.points} pts</span></strong>{question.options ? <><p>Your answer: {selected.length ? selected.map(label).join(', ') : 'No answer'}</p><small className={question.is_correct ? 'is-correct' : 'is-incorrect'}>{question.is_correct ? 'Correct' : 'Incorrect'} · Correct answer: {correct.map(label).join(', ') || 'Not available'}</small></> : <><p>Your answer: {question.student_response || 'No answer'}</p>{question.accepted_response && <small className={question.is_correct ? 'is-correct' : 'is-incorrect'}>{question.is_correct ? 'Correct' : 'Review answer'} · Accepted answer: {question.accepted_response}</small>}</>}{question.explanation && <small className="quiz-review-explanation">Explanation: {question.explanation}</small>}{question.teacher_feedback && <small className="quiz-review-feedback">Teacher feedback: {question.teacher_feedback}</small>}</article>
    })}</section>
  }
  const wasEnrolledByAssessmentClose = (studentId: string, quiz: Quiz) => {
    if (!quiz.published_at) return true
    const enrolledAt = Date.parse(enrollmentTimeByStudent[studentId] ?? '')
    const closesAt = Date.parse(quiz.closes_at)
    return !Number.isFinite(enrolledAt) || !Number.isFinite(closesAt) || enrolledAt <= closesAt
  }

  const exportQuizRoster = (quiz: Quiz) => {
    const quizAttempts = attemptsForQuiz(quiz.id)
    const ids = [...new Set([...enrolledStudentIds, ...quizAttempts.map(attempt => attempt.student_id)])]
    const csvCell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = `'${text}`
      return `"${text.replace(/"/g, '""')}"`
    }
    const rows: unknown[][] = [['Student ID', 'Student name', 'Attempts', 'Latest status', 'Latest score', 'Maximum score', 'Latest submission']]
    for (const id of ids) {
      const studentAttempts = quizAttempts.filter(attempt => attempt.student_id === id)
      const latest = studentAttempts[0]
      const status = !latest ? wasEnrolledByAssessmentClose(id, quiz) ? 'Not started' : 'Joined after assessment closed' : latest.status === 'in_progress' ? 'In progress' : latest.status === 'needs_grading' ? 'Needs grading' : latest.status === 'expired' ? 'Expired' : 'Submitted'
      rows.push([students.find(student => student.id === id)?.student_number ?? '', studentName(id), studentAttempts.length, status, latest?.score ?? '', latest?.max_score ?? '', latest?.submitted_at ? new Date(latest.submitted_at).toLocaleString() : ''])
    }
    const blob = new Blob([`\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${quiz.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'assessment'}-roster.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }
  const exportQuestionBank = () => {
    const csvCell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = `'${text}`
      return `"${text.replace(/"/g, '""')}"`
    }
    const rows: unknown[][] = [['Question', 'Type', 'Choices', 'Correct answer(s)', 'Expected response', 'Numeric tolerance', 'Exact-match grading', 'Explanation', 'Points', 'Topic']]
    for (const question of manageableQuestions) {
      const answerIndices = question.question_type === 'multiple_select'
        ? question.answer_indices ?? []
        : question.answer_index === null ? [] : [question.answer_index]
      const correctAnswers = answerIndices.map(index => question.options?.[index] ?? '').filter(Boolean).join(' | ')
      rows.push([
        question.prompt,
        questionTypeLabel(question),
        question.options?.join(' | ') ?? '',
        correctAnswers,
        question.expected_response,
        question.question_type === 'numeric' ? question.numeric_tolerance : '',
        question.auto_grade_exact ? 'Yes' : 'No',
        question.explanation,
        question.points,
        topicName(question.topic_id),
      ])
    }
    const blob = new Blob([`\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'quorvia-question-bank.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }
  const activeQuizData = quizzes.find(quiz => quiz.id === activeQuiz)
  const visibleQuizzes = quizzes.filter(quiz => (canManage || quiz.published_at) && (activeQuiz || `${quiz.title} ${quiz.instructions} ${quiz.activity_type} ${topicName(quiz.topic_id)}`.toLowerCase().includes(assessmentSearch.trim().toLowerCase())))
  const hasAnswer = (question: SafeQuestion) => question.question_type === 'short_answer' || question.question_type === 'numeric'
    ? Boolean(textAnswers[question.question_id]?.trim())
    : question.question_type === 'multiple_select'
      ? Boolean(multiAnswers[question.question_id]?.length)
      : answers[question.question_id] !== undefined
  const questionSaveState = (question: SafeQuestion) => saveStates[question.question_id] ?? (hasAnswer(question) ? 'saved' : '')
  const answeredQuestionCount = safeQuestions.filter(hasAnswer).length
  const manageableQuestions = useMemo(() => questions.filter(question =>
    (bankTypeFilter === 'all' || question.question_type === bankTypeFilter)
    && `${question.prompt} ${topicName(question.topic_id)}`.toLowerCase().includes(bankSearch.trim().toLowerCase())
  ), [questions, bankTypeFilter, bankSearch, topics])
  const selectedPoints = questions.filter(question => selectedQuestions.includes(question.id)).reduce((total, question) => total + Number(question.points), 0)
  const previewAssessment = () => {
    const form = quizFormRef.current
    if (!form) return
    const values = new FormData(form)
    setAssessmentPreview({
      title: String(values.get('title') ?? '').trim() || 'Untitled assessment',
      activity: values.get('activity_type') === 'exam' ? 'exam' : 'quiz',
      instructions: String(values.get('instructions') ?? '').trim(),
      timeLimit: String(values.get('time_limit_minutes') ?? '30'),
      attempts: String(values.get('attempts_allowed') ?? '1'),
      shuffled: values.get('shuffle_questions') === 'on',
      questions: selectedQuestions.map(id => questions.find(question => question.id === id)).filter((question): question is Question => Boolean(question)),
    })
  }
  const openNewQuestion = () => {
    questionFormRef.current?.reset()
    setEditingQuestionId(null)
    setQuestionType('multiple_choice')
    setMultipleChoiceAnswerIndex(0); setTrueFalseAnswerIndex(0)
    setQuestionDraftPreview({ prompt: '', question_type: 'multiple_choice', options: [], points: '1' })
    setChoiceText('')
    setCorrectChoiceIndices([])
    setError('')
    setNotice('')
    setQuestionModalOpen(true)
  }

  return <section id="quizzes-panel" className="assignments-panel quizzes-panel">
    <div className="classwork-header"><div><div className="eyebrow eyebrow-dark">QUIZZES & EXAMS</div><h2>Quizzes and exams</h2><p>{canManage ? 'Build a class question bank and publish timed quizzes or objective exams.' : 'Take available quizzes and exams, then review your attempt scores.'}</p></div><div className="classwork-quick-actions">{canManage && <><Button type="button" size="sm" onClick={openNewQuestion}><Plus size={14} /> Add question</Button><Button type="button" size="sm" variant="outline" onClick={() => { quizFormRef.current?.reset(); setEditingDraftId(null); setSelectedQuestions([]); setAssessmentPreview(null); setError(''); setNotice(''); setQuizModalOpen(true); window.requestAnimationFrame(syncAssessmentCloseMinimum) }}><Clock3 size={14} /> New quiz or exam</Button></>}<div className="classwork-count">{quizzes.filter(quiz => quiz.published_at && !quiz.archived_at).length} published</div></div></div>
    {canManage && <div className="quiz-archive-switch"><span>{showArchived ? 'Archived assessments are closed to new attempts.' : 'Published assessments are open according to their schedule.'}</span><Button type="button" size="sm" variant="outline" onClick={() => setShowArchived(value => !value)}>{showArchived ? 'View active assessments' : 'View archived assessments'}</Button></div>}
    {error && <div className="inline-error classwork-load-error" role="alert"><span>{error}</span><Button type="button" size="sm" variant="outline" disabled={refreshing} onClick={() => void refreshAssessments()}><RefreshCw size={13} className={refreshing ? 'is-spinning' : ''} />{refreshing ? 'Retrying�' : 'Retry'}</Button></div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {!activeQuiz && quizzes.some(quiz => canManage || quiz.published_at) && <label className="classwork-search"><Search size={15} /><input type="search" aria-label="Search quizzes, exams, and topics" placeholder="Search titles, instructions, or topics" value={assessmentSearch} onChange={event => setAssessmentSearch(event.target.value)} /><span>{visibleQuizzes.length} of {quizzes.filter(quiz => canManage || quiz.published_at).length}</span></label>}
    {canManage && <>
      {questionModalOpen && createPortal(<div className="classwork-modal-backdrop quiz-question-editor-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) { setQuestionModalOpen(false); setEditingQuestionId(null) } }}><section ref={questionDialogRef} className="classwork-modal" role="dialog" aria-modal="true" aria-labelledby="question-modal-title"><div className="classwork-modal-heading"><div><span className="section-kicker">QUESTION BANK</span><h2 id="question-modal-title">{editingQuestionId ? 'Edit question' : 'Add a question'}</h2></div><button ref={questionCloseRef} type="button" className="icon-button" aria-label="Close question form" disabled={busy} onClick={() => { setQuestionModalOpen(false); setEditingQuestionId(null) }}>x</button></div><form ref={questionFormRef} className="panel material-form" onSubmit={addQuestion} onInput={event => syncQuestionDraftPreview(event.currentTarget)}><div className="admin-heading"><div className="panel-mark"><CircleHelp size={17} /></div><div><span className="section-kicker">QUESTION BANK</span><h2>{editingQuestionId ? 'Edit a saved question' : 'Add a question'}</h2></div></div><div className="material-form-grid"><label>Question type<select name="question_type" value={questionType} onChange={event => { const nextType = event.target.value as Question['question_type']; setQuestionType(nextType); if (event.currentTarget.form) syncQuestionDraftPreview(event.currentTarget.form) }}><option value="multiple_choice">Multiple choice</option><option value="multiple_select">Multiple select</option><option value="true_false">True or false</option><option value="short_answer">Written response</option><option value="numeric">Numeric response</option></select></label><label>Topic<select name="topic_id" defaultValue=""><option value="">General</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label><label>Points<input name="points" type="number" min="0.01" step="0.01" defaultValue="1" required /></label><label className="quiz-question-wide">Question<textarea name="prompt" rows={2} maxLength={8000} required placeholder="Write the question" /></label>{questionType === 'multiple_choice' || questionType === 'multiple_select' ? <><label className="quiz-question-wide">Choices, one per line<textarea name="options" value={choiceText} onChange={event => { const nextText = event.target.value; const previousChoices = choiceText.split('\n').map(value => value.trim()).filter(Boolean); const nextChoices = nextText.split('\n').map(value => value.trim()).filter(Boolean); setChoiceText(nextText); setMultipleChoiceAnswerIndex(index => remapChoiceIndices(previousChoices, nextChoices, [index])[0] ?? Math.min(index, Math.max(0, nextChoices.length - 1))); setCorrectChoiceIndices(indices => remapChoiceIndices(previousChoices, nextChoices, indices)) }} rows={4} maxLength={3000} required placeholder={'First choice\nSecond choice\nThird choice'} /></label>{questionType === 'multiple_select' ? <div className="quiz-correct-choice-list"><strong>Select every correct choice</strong>{choiceText.split('\n').map(value => value.trim()).filter(Boolean).map((value, index) => <label key={`${index}-${value}`}><input type="checkbox" name="correct_choice" value={index} checked={correctChoiceIndices.includes(index)} onChange={event => setCorrectChoiceIndices(previous => event.target.checked ? [...previous, index] : previous.filter(item => item !== index))} /><span>{value}</span></label>)}</div> : <label>Correct choice<select name="answer_index" value={multipleChoiceAnswerIndex} onChange={event => setMultipleChoiceAnswerIndex(Number(event.target.value))}>{choiceText.split('\n').map(value => value.trim()).filter(Boolean).map((value, index) => <option key={`${index}-${value}`} value={index}>{value}</option>)}</select></label>}<label>Explanation (optional)<input name="explanation" maxLength={4000} placeholder="Shown to teachers" /></label></> : questionType === 'true_false' ? <><label>Correct answer<select name="true_false_answer" value={trueFalseAnswerIndex} onChange={event => setTrueFalseAnswerIndex(Number(event.target.value))}><option value="0">True</option><option value="1">False</option></select></label><label>Explanation (optional)<input name="explanation" maxLength={4000} placeholder="Shown to teachers" /></label></> : questionType === "numeric" ? <><label>Accepted numeric value<input type="number" name="expected_response" step="any" required placeholder="e.g. 3.14" /></label><label>Allowed tolerance<input type="number" name="numeric_tolerance" min="0" step="any" defaultValue="0" required /></label><label>Explanation (optional)<input name="explanation" maxLength={4000} placeholder="Shown to teachers" /></label></> : <><label className="assignment-checkbox quiz-auto-grade-toggle"><input name="auto_grade_exact" type="checkbox" /> Auto-grade exact matches (ignores letter case)</label><label className="quiz-question-wide">{questionType === 'short_answer' && 'Expected response or private grading notes'}<textarea name="expected_response" rows={3} maxLength={4000} placeholder="If exact-match grading is on, enter the accepted answer here." /></label></>}</div><details className="quiz-question-preview"><summary>Preview the student view</summary><article><div><span>{questionDraftPreview.question_type === 'multiple_select' ? 'Select all that apply' : questionDraftPreview.question_type === 'short_answer' ? 'Written response' : questionDraftPreview.question_type === 'numeric' ? 'Numeric response' : 'Choose one answer'}</span><b>{questionDraftPreview.points ? `${questionDraftPreview.points} ${questionDraftPreview.points === '1' ? 'point' : 'points'}` : 'Points not set'}</b></div><h3>{questionDraftPreview.prompt.trim() || 'Your question will appear here'}</h3>{questionDraftPreview.options.length ? <ul>{questionDraftPreview.options.map((option, index) => <li key={`${index}-${option}`}>{questionDraftPreview.question_type === 'multiple_select' ? <span className="quiz-question-preview-box" /> : <span className="quiz-question-preview-radio" />}{option}</li>)}</ul> : questionDraftPreview.question_type === 'numeric' ? <div className="quiz-question-preview-input">Enter a number</div> : questionDraftPreview.question_type === 'short_answer' ? <div className="quiz-question-preview-input quiz-question-preview-response">Your response</div> : <p>Add choices above to preview the answer options.</p>}<small>Answer keys and teacher-only notes are never shown in this preview.</small></article></details><div className="material-form-actions"><div className="quiz-question-actions">{editingQuestionId && <Button type="button" variant="outline" disabled={busy} onClick={() => { setQuestionModalOpen(false); setEditingQuestionId(null) }}>Cancel edit</Button>}<Button disabled={busy}>{editingQuestionId ? 'Save changes' : 'Save question'}</Button></div><span>Questions in published assessments or attempts are locked.</span></div></form></section></div>, document.body)}
      {questions.length > 0 && <div className="question-bank-list"><div className="question-bank-heading"><h3>Question bank <span>{manageableQuestions.length} of {questions.length}</span></h3><Button type="button" size="sm" variant="outline" disabled={!manageableQuestions.length} onClick={exportQuestionBank}><Download size={13} /> Export CSV</Button></div><div className="question-bank-filters"><input aria-label="Search question bank" value={bankSearch} onChange={event => setBankSearch(event.target.value)} placeholder="Search questions or topics" /><select aria-label="Filter question type" value={bankTypeFilter} onChange={event => setBankTypeFilter(event.target.value as typeof bankTypeFilter)}><option value="all">All types</option><option value="multiple_choice">Multiple choice</option><option value="multiple_select">Multiple select</option><option value="true_false">True or false</option><option value="short_answer">Written response</option><option value="numeric">Numeric response</option></select></div>{manageableQuestions.length ? manageableQuestions.map(question => <article className="question-bank-row" key={question.id}><div><strong>{question.prompt}</strong><span>{topicName(question.topic_id)} · {questionTypeLabel(question)} · {question.points} points</span></div><button className="icon-button" disabled={busy} aria-label="Edit question" title="Edit question" onClick={() => editQuestion(question)}><SquarePen size={14} /></button><button className="icon-button" disabled={busy} aria-label="Duplicate question" title="Duplicate question" onClick={() => void duplicateQuestion(question)}><Copy size={14} /></button><button className="icon-button" disabled={busy} aria-label="Copy question to another class" title="Copy to another class" onClick={() => void openCopyToClass(question)}><ArrowRight size={14} /></button><button className="icon-button" disabled={busy} aria-label="Delete question" onClick={() => void deleteQuestion(question)}>x</button></article>) : <div className="question-bank-filter-empty"><p>No saved questions match these filters.</p><Button type="button" size="sm" variant="outline" onClick={() => { setBankSearch(''); setBankTypeFilter('all') }}>Clear search and type</Button></div>}</div>}
      {createPortal(<div className={`classwork-modal-backdrop ${quizModalOpen ? '' : 'is-closed'}`} onMouseDown={event => { if (event.target === event.currentTarget && !busy) setQuizModalOpen(false) }}><section ref={quizDialogRef} className="classwork-modal classwork-modal-wide" role="dialog" aria-modal="true" aria-labelledby="quiz-modal-title"><div className="classwork-modal-heading"><div><span className="section-kicker">TEACHER TOOLS</span><h2 id="quiz-modal-title">{editingDraftId ? 'Edit assessment draft' : 'Create quiz or exam'}</h2></div><div className="quiz-modal-heading-actions"><Button type="button" size="sm" variant="outline" disabled={selectedQuestions.length === 0} onClick={previewAssessment}><Eye size={14} /> Preview for students</Button><button ref={quizCloseRef} type="button" className="icon-button" aria-label="Close assessment form" disabled={busy} onClick={() => setQuizModalOpen(false)}>x</button></div></div><form ref={quizFormRef} className="panel material-form quiz-create-form" onSubmit={createQuiz}><div className="admin-heading"><div className="panel-mark"><Clock3 size={17} /></div><div><span className="section-kicker">TEACHER TOOLS</span><h2>{editingDraftId ? 'Edit assessment draft' : 'Publish a timed quiz or exam'}</h2></div></div><div className="material-form-grid"><label>Activity type<select name="activity_type" defaultValue="quiz"><option value="quiz">Quiz</option><option value="exam">Examination</option></select></label><label>Title<input name="title" maxLength={180} required placeholder="Unit 1 check-in" /></label><label>Topic<select name="topic_id" defaultValue=""><option value="">General</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label><label>Opens at<input name="opens_at" type="datetime-local" defaultValue={localDateTime(new Date())} onChange={syncAssessmentCloseMinimum} required /></label><label>Closes at<input name="closes_at" type="datetime-local" defaultValue={localDateTime(new Date(Date.now() + 7 * 86400000))} required /></label><label>Time limit (minutes)<input name="time_limit_minutes" type="number" min="1" max="180" defaultValue="30" required /></label><label>Attempts allowed<input name="attempts_allowed" type="number" min="1" max="10" defaultValue="1" required /></label><label className="assignment-checkbox"><input name="shuffle_questions" type="checkbox" /> Shuffle question order for each attempt</label></div><label className="material-description-label">Instructions<textarea name="instructions" rows={2} maxLength={10000} placeholder="Optional directions" /></label><div className="quiz-question-picker"><strong>Select questions · {selectedQuestions.length} selected · {selectedPoints} pts</strong>{selectedQuestions.length === 0 && <small className="quiz-question-picker-hint">Select at least one question to save or publish.</small>}{questions.length === 0 ? <div className="quiz-question-picker-empty"><p>Add your first question to this class question bank.</p><Button type="button" size="sm" variant="outline" onClick={openNewQuestion}><Plus size={13} /> Add question</Button></div> : manageableQuestions.length === 0 ? <div className="quiz-question-picker-empty"><p>No questions match the current search and type filters.</p><div className="quiz-question-picker-empty-actions"><Button type="button" size="sm" variant="outline" onClick={() => { setBankSearch(''); setBankTypeFilter('all') }}>Clear question filters</Button><Button type="button" size="sm" onClick={openNewQuestion}><Plus size={13} /> Add question</Button></div></div> : manageableQuestions.map(question => <label key={question.id}><input type="checkbox" checked={selectedQuestions.includes(question.id)} onChange={() => toggleQuestion(question.id)} /><span>{question.prompt}</span><small>{question.points} pts</small></label>)}</div>{assessmentPreview && <section className="quiz-student-preview" aria-label="Student preview"><header><div><span className="section-kicker">STUDENT VIEW · PREVIEW ONLY</span><h3>{assessmentPreview.title}</h3><p>{assessmentPreview.instructions || "No instructions added."}</p></div><Button type="button" size="sm" variant="outline" onClick={() => setAssessmentPreview(null)}>Close preview</Button></header><div className="quiz-preview-meta"><span>{assessmentPreview.activity === "exam" ? "Examination" : "Quiz"}</span><span>{assessmentPreview.timeLimit} minutes</span><span>{assessmentPreview.attempts} {Number(assessmentPreview.attempts) === 1 ? "attempt" : "attempts"}</span><span>{assessmentPreview.questions.length} questions · {assessmentPreview.questions.reduce((sum, question) => sum + Number(question.points), 0)} points</span>{assessmentPreview.shuffled && <span>Question order is shuffled</span>}</div><div className="quiz-preview-questions">{assessmentPreview.questions.map((question, index) => <article key={question.id}><div><span>QUESTION {index + 1} · {questionTypeLabel(question)}</span><small>{question.points} pts</small></div><h4>{question.prompt}</h4>{question.question_type === "short_answer" ? <textarea rows={3} disabled placeholder="Student written response" /> : question.question_type === "numeric" ? <input disabled placeholder="Student numeric response" /> : <ul>{(question.options ?? []).map((option, optionIndex) => <li key={`${question.id}-${optionIndex}`}><span className={`quiz-preview-choice-mark ${question.question_type === "multiple_select" ? "multiple-select" : ""}`} />{option}</li>)}</ul>}</article>)}</div></section>}{selectedQuestions.length > 0 && <div className="quiz-selected-order"><div className="quiz-selected-order-heading"><strong>Question order</strong><span>Used when shuffling is off</span></div>{selectedQuestions.map((id, index) => { const question = questions.find(row => row.id === id); if (!question) return null; return <div className="quiz-selected-order-row" key={id}><span className="quiz-selected-order-number">{index + 1}</span><span className="quiz-selected-order-prompt">{question.prompt}</span><small>{question.points} pts</small><div className="quiz-selected-order-actions"><button type="button" className="icon-button" aria-label={`Move question ${index + 1} up`} disabled={index === 0} onClick={() => moveSelectedQuestion(id, -1)}><ArrowUp size={14} /></button><button type="button" className="icon-button" aria-label={`Move question ${index + 1} down`} disabled={index === selectedQuestions.length - 1} onClick={() => moveSelectedQuestion(id, 1)}><ArrowDown size={14} /></button><button type="button" className="icon-button" aria-label={`Remove question ${index + 1}`} onClick={() => toggleQuestion(id)}><X size={14} /></button></div></div> })}</div>}<div className="material-form-actions quiz-publish-actions"><div>{editingDraftId && <Button type="button" variant="outline" disabled={busy} onClick={cancelDraftEdit}>Cancel edit</Button>}<Button type="submit" name="intent" value="draft" variant="secondary" disabled={busy || selectedQuestions.length === 0}>{editingDraftId ? 'Update draft' : 'Save draft'}</Button><Button type="submit" name="intent" value="publish" disabled={busy || selectedQuestions.length === 0}><Send size={14} /> {busy ? 'Saving...' : editingDraftId ? 'Save & publish' : 'Publish activity'}</Button></div><span>Drafts stay hidden from students. Publishing locks the settings and questions.</span></div></form></section></div>, document.body)}
    </>}
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading quizzes...</p></div> : quizzes.filter(quiz => canManage || quiz.published_at).length === 0 ? <div className="empty-state"><div className="empty-icon"><CircleHelp size={20} /></div><h2>No quizzes yet</h2><p>{canManage ? 'Add questions above, then publish a quiz.' : 'Your teacher has not published a quiz yet.'}</p></div> : visibleQuizzes.length === 0 ? <div className="empty-state"><div className="empty-icon"><Search size={20} /></div><h2>No matching assessments</h2><p>Try another title, instruction, or topic, or clear your search.</p><Button type="button" size="sm" variant="outline" onClick={() => setAssessmentSearch('')}>Clear search</Button></div> : <div className="quiz-list">{visibleQuizzes.map(quiz => {
      const quizAttempts = attemptsForQuiz(quiz.id)
      const expectedEnrollmentIds = enrolledStudentIds.filter(id => wasEnrolledByAssessmentClose(id, quiz))
      const lateEnrollmentCount = enrolledStudentIds.filter(id => !expectedEnrollmentIds.includes(id) && !quizAttempts.some(attempt => attempt.student_id === id)).length
      const quizRequests = missedExamRequests.filter(request => request.quiz_id === quiz.id)
      const inProgress = quizAttempts.find(attempt => attempt.status === 'in_progress')
      const submitted = quizAttempts.filter(attempt => attempt.status !== 'in_progress')
      const canStart = !quiz.archived_at && new Date(quiz.opens_at).getTime() <= clock && new Date(quiz.closes_at).getTime() > clock && submitted.length < quiz.attempts_allowed && !inProgress
      return <article id={`quiz-${quiz.id}`} tabIndex={-1} className="quiz-card" key={quiz.id}><div className="quiz-card-heading"><div><span className="section-kicker">{quiz.activity_type === 'exam' ? 'EXAMINATION' : 'QUIZ'} · {topicName(quiz.topic_id)}</span><h3>{quiz.title}</h3></div>{!quiz.published_at && <span className="quiz-draft-badge">Draft</span>}{quiz.archived_at && <span className="quiz-draft-badge">Archived</span>}<span className="quiz-time-limit"><Clock3 size={13} /> {quiz.time_limit_minutes} min</span></div>{quiz.instructions && <p>{quiz.instructions}</p>}{!canManage && <div className="quiz-proctor-disclosure"><span><Camera size={16} /><Mic size={15} /></span><div><strong>Camera and microphone are required</strong><p>Starting this assessment requests camera and microphone access. Your live feed is shared with the teacher when they open live view. It is not recorded. Automated face and eye-direction flags can be inaccurate and are for teacher review, not proof of cheating.</p></div></div>}<div className="quiz-card-meta"><span>Opens {new Date(quiz.opens_at).toLocaleString()}</span><span>Closes {new Date(quiz.closes_at).toLocaleString()}</span></div>{canManage ? <div className="quiz-teacher-results"><div className="quiz-teacher-toolbar"><strong>{quizAttempts.length} {quizAttempts.length === 1 ? 'attempt' : 'attempts'}</strong><span className="quiz-roster-counts">{new Set(quizAttempts.map(attempt => attempt.student_id)).size} started · {quizAttempts.filter(attempt => attempt.status === "needs_grading").length} to grade · {expectedEnrollmentIds.filter(id => !quizAttempts.some(attempt => attempt.student_id === id)).length} not started</span>{lateEnrollmentCount > 0 && <span className="quiz-roster-counts">{lateEnrollmentCount} joined after close · not expected to start</span>}<Button type="button" size="sm" variant="outline" disabled={busy || (!quiz.results_released_at && (!quizAttempts.some(attempt => attempt.status !== "in_progress") || quizAttempts.some(attempt => attempt.status === "needs_grading")))} onClick={() => setQuizConfirmation({ kind: 'release', quiz })}>{quiz.results_released_at ? "Hide answer review" : "Release answer review"}</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => exportQuizRoster(quiz)}><Download size={13} /> Export roster CSV</Button>{!quiz.published_at ? <div className="quiz-draft-actions"><Button type="button" size="sm" className="quiz-publish-draft-button" disabled={busy} onClick={() => void editDraft(quiz)}>Edit draft</Button><Button type="button" size="sm" className="quiz-discard-draft-button" disabled={busy} onClick={() => setDraftToDiscard(quiz)}>Discard</Button><Button type="button" size="sm" className="quiz-publish-draft-button" disabled={busy} onClick={() => void publishDraft(quiz)}>Publish</Button></div> : <div className="quiz-draft-actions"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setQuizConfirmation({ kind: 'archive', quiz })}>{quiz.archived_at ? 'Reopen assessment' : 'Close to new attempts'}</Button></div>}</div>{quizRequests.length > 0 && <section className="quiz-missed-requests"><div><span className="section-kicker">MISSED EXAM REQUESTS</span><h4>Teacher review</h4></div>{quizRequests.map(request => { const key = `request:${request.id}`; const codeValue = issuedAccessCodes[key]; const codeExpired = Boolean(codeValue && Date.parse(codeValue.expiresAt) <= clock); return <article id={`quiz-missed-request-${request.id}`} tabIndex={-1} className={`quiz-missed-request ${notificationRequest === request.id ? 'quiz-missed-request-focus' : ''}`} key={request.id}><div><strong>{studentName(request.student_id)}</strong><p>{request.reason}</p><small>{request.status === 'code_issued' ? 'Approved · awaiting student code redemption' : request.status}</small></div><div className="quiz-missed-request-actions">{(request.status === 'pending' || request.status === 'code_issued') && <Button type="button" size="sm" disabled={busy} onClick={() => void issueAccessCode('request', request.id)}><KeyRound size={14} /> {request.status === 'code_issued' ? 'Replace code' : 'Approve & issue code'}</Button>}{request.status === 'pending' && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void declineExamRequest(request.id)}>Decline</Button>}{codeValue && <div className={`quiz-one-time-code ${codeExpired ? 'is-expired' : ''}`}><span>{codeExpired ? 'This code expired. Issue a replacement.' : 'Give this code to ' + studentName(request.student_id) + ' | valid for 30 minutes.'}</span><code>{codeExpired ? 'EXPIRED' : codeValue.code}</code>{!codeExpired && <button type="button" onClick={() => void copyAccessCode(key, codeValue.code)}>{copiedAccessCodeKey === key ? 'Copied' : 'Copy code'}</button>}</div>}</div></article>})}</section>}{expectedEnrollmentIds.filter(id => !quizAttempts.some(attempt => attempt.student_id === id)).map(id => <div className="quiz-teacher-attempt quiz-attempt-not-started" key={`${quiz.id}-${id}`}><div className="quiz-teacher-result-row"><span>{studentName(id)}{students.find(student => student.id === id)?.student_number ? ` · ID ${students.find(student => student.id === id)?.student_number}` : ""}</span><small>Not started</small></div></div>)}{quizAttempts.length > 0 && quizAttempts.map(attempt => <div id={`quiz-attempt-${attempt.id}`} tabIndex={-1} className="quiz-teacher-attempt" key={attempt.id}><div className="quiz-teacher-result-row"><span>{studentName(attempt.student_id)}{students.find(student => student.id === attempt.student_id)?.student_number ? ` · ID ${students.find(student => student.id === attempt.student_id)?.student_number}` : ''} · attempt {attempt.attempt_number}</span>{attempt.time_expired && attempt.status !== 'expired' && <em className="quiz-time-expired">Timed out</em>}<small>{attempt.proctor_locked_at ? 'Locked · teacher code required' : attempt.status === 'in_progress' ? 'In progress' : attempt.status === 'expired' ? 'Expired' : attempt.status === 'needs_grading' ? `Pending written grading · ${attempt.score}/${attempt.max_score}` : `${attempt.score}/${attempt.max_score}`}</small></div>{((attempt.proctor_flag_count ?? proctorFlags.filter(flag => flag.attempt_id === attempt.id).length) > 0 || attempt.proctor_locked_at) && <div className="quiz-proctor-review"><strong>{attempt.proctor_flag_count ?? proctorFlags.filter(flag => flag.attempt_id === attempt.id).length} proctor flag{(attempt.proctor_flag_count ?? proctorFlags.filter(flag => flag.attempt_id === attempt.id).length) === 1 ? "" : "s"}</strong>{proctorFlags.filter(flag => flag.attempt_id === attempt.id).slice(0,3).map(flag => <p key={flag.id}><span>{flag.flag_code.replaceAll("_"," ")}</span> · {flag.message} <time>{new Date(flag.created_at).toLocaleTimeString()}</time></p>)}{attempt.proctor_locked_at && <div className="quiz-lock-recovery"><span>Student is locked out. Saved answers are preserved; issuing a code does not submit the exam.</span>{(() => {
  const codeKey = `attempt:${attempt.id}`
  const issuedCode = issuedAccessCodes[codeKey]
  const expired = Boolean(issuedCode && Date.parse(issuedCode.expiresAt) <= clock)
  return issuedCode ? <div className={`quiz-one-time-code ${expired ? 'is-expired' : ''}`}><span>{expired ? 'This code expired. Issue a replacement.' : `Valid until ${new Date(issuedCode.expiresAt).toLocaleTimeString()}.`}</span><code>{expired ? 'EXPIRED' : issuedCode.code}</code>{expired ? <Button type="button" size="sm" disabled={busy} onClick={() => void issueAccessCode('attempt', attempt.id)}><KeyRound size={14} /> Replace code</Button> : <><button type="button" onClick={() => void copyAccessCode(codeKey, issuedCode.code)}>{copiedAccessCodeKey === codeKey ? 'Copied' : 'Copy code'}</button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setCodeToReplace({ attemptId: attempt.id, quizTitle: quiz.title, studentName: studentName(attempt.student_id) })}><KeyRound size={14} /> Replace code</Button></>}</div> : <Button type="button" size="sm" disabled={busy} onClick={() => void issueAccessCode('attempt', attempt.id)}><KeyRound size={14} /> Issue continuation code</Button>
})()}</div>}</div>}{attempt.status === "in_progress" && <div className="quiz-live-watch-actions">{watchAttemptId === attempt.id ? <><Button type="button" size="sm" variant="outline" onClick={() => setWatchAttemptId("closed")}>Close live view</Button><ProctoringLoadBoundary><Suspense fallback={<div className="quiz-proctor-loading" role="status"><span className="loading-mark" />Loading live monitoring...</div>}><QuizProctoring mode="teacher" attemptId={attempt.id} userId={userId} peerId={attempt.student_id} /></Suspense></ProctoringLoadBoundary></> : <Button type="button" size="sm" onClick={() => setWatchAttemptId(attempt.id)}>Watch live camera and mic</Button>}</div>}{teacherResponses.filter(response => response.attempt_id === attempt.id && response.question_type === "short_answer").map(response => <article className="quiz-written-response" key={response.id}><strong>{response.prompt} · {response.max_points} pts</strong>{response.expected_response && <small className="quiz-marking-note">Teacher notes: {response.expected_response}</small>}<p>{response.response_text}</p><form className="quiz-grade-written" onSubmit={event => void gradeResponse(event, response)}><label>Score<input name="score" type="number" min="0" max={response.max_points} step="0.01" defaultValue={response.manual_points_awarded ?? ''} required /></label><label>Feedback<textarea name="feedback" rows={2} maxLength={10000} defaultValue={response.teacher_feedback ?? ''} placeholder="Optional feedback" /></label><Button size="sm" disabled={busy}>{response.manual_points_awarded === null ? 'Grade response' : 'Update grade'}</Button></form></article>)}{teacherResponses.filter(response => response.attempt_id === attempt.id && response.response_text === null).map(renderObjectiveReview)}{teacherResponses.filter(response => response.attempt_id === attempt.id && response.question_type === "numeric").map(renderNumericReview)}</div>)}</div> : <><div className="quiz-attempt-history">{submitted.map(attempt => <div className="quiz-student-attempt" key={attempt.id}><span>Attempt {attempt.attempt_number}: {attempt.time_expired && attempt.status !== 'expired' ? 'Timed out - ' : ''}{attempt.status === 'expired' ? 'Time expired' : attempt.status === 'needs_grading' ? `Awaiting written grading · ${attempt.score}/${attempt.max_score} so far` : `${attempt.score}/${attempt.max_score}`}</span>{(studentResponses[attempt.id] ?? []).map(response => <div className="quiz-student-feedback" key={response.question_id}><strong>{response.prompt}</strong><p>{response.response_text}</p>{response.awarded_points === null ? <small>Waiting for teacher feedback</small> : <><small>{response.awarded_points} / {response.points} points</small>{response.feedback && <p>{response.feedback}</p>}</>}</div>)}{renderReleasedReview(attempt.id)}</div>)}</div>{inProgress && <div className="quiz-attempt-history"><span>Attempt {inProgress.attempt_number} is in progress · ends {new Date(inProgress.ends_at).toLocaleTimeString()}</span></div>}{activeQuiz === quiz.id && activeAttempt ? <div className="quiz-taking">{proctorLocked && <form className="quiz-inline-unlock" onSubmit={event => { event.preventDefault(); void continueLockedAttempt(activeQuizData!,activeAttempt) }}><span>The attempt is locked again. Another teacher code is required to continue.</span><input aria-label="Teacher continuation code" inputMode="text" autoComplete="one-time-code" autoCapitalize="characters" maxLength={10} value={resumeCode} onChange={event => setResumeCode(event.target.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0,10))} placeholder="10-character teacher code" /><Button size="sm" disabled={resumeCodeBusy || resumeCode.length !== 10}>{resumeCodeBusy ? "Verifying..." : "Continue exam"}</Button></form>}<div className={`quiz-countdown ${remainingSeconds < 60 ? 'urgent' : ''}`}><Clock3 size={14} /> {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')} remaining</div><ProctoringLoadBoundary><Suspense fallback={<div className="quiz-proctor-loading" role="status"><span className="loading-mark" />Connecting live monitoring...</div>}><QuizProctoring mode="student" attemptId={activeAttempt.id} userId={userId} peerId={activeQuizData?.author_id || userId} stream={proctorStream ?? undefined} onFlag={(count, locked) => onProctorFlag(activeAttempt.id, count, locked)} /></Suspense></ProctoringLoadBoundary>{(activeAttempt.proctor_flag_count ?? 0) > 0 && <div className="quiz-proctor-progress" role="status"><ShieldCheck size={14} /> Warning {activeAttempt.proctor_flag_count} of 3. Automated camera checks can be inaccurate; your teacher reviews the context.</div>}<div className="quiz-integrity-notice"><ShieldCheck size={14} /><span>Question text selection and normal copy actions are disabled. Leaving the assessment covers the questions and counts as a focus warning; the timer continues. Websites cannot reliably block operating-system screenshots or photos from another device.</span></div><div className="quiz-save-status"><span>{Object.values(saveStates).includes('error') ? 'Some answers need saving.' : Object.values(saveStates).includes('saving') ? 'Saving answers...' : 'Answers save automatically'}</span>{Object.values(saveStates).includes('error') && <button type="button" disabled={!navigator.onLine} onClick={retryPendingAnswers}>Retry saves</button>}</div>{activeQuizData?.instructions && <p className="quiz-instructions">{activeQuizData.instructions}</p>}<nav className="quiz-question-nav" aria-label="Jump to a question">{safeQuestions.map((question, index) => { const answered = hasAnswer(question); return <button type="button" key={question.question_id} className={answered ? 'answered' : ''} aria-label={`Question ${index + 1}, ${answered ? 'answered' : 'unanswered'}`} onClick={() => { const target = document.getElementById(`quiz-question-${question.question_id}`); target?.focus({ preventScroll: true }); target?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>{index + 1}</button> })}</nav>{safeQuestions.map((question, index) => <fieldset id={`quiz-question-${question.question_id}`} className="quiz-question" key={question.question_id} disabled={busy || proctorLocked} tabIndex={-1}><legend>{index + 1}. {question.prompt} <small>{question.points} pts</small> <small className={`quiz-question-save ${questionSaveState(question)}`}>{saveStates[question.question_id] === 'saving' ? 'Saving...' : saveStates[question.question_id] === 'error' ? 'Not saved' : (questionSaveState(question) === 'saved') ? 'Saved' : ''}</small></legend>{question.question_type === 'numeric' ? <label className="quiz-written-input">Your numeric answer<input type="number" step="any" value={textAnswers[question.question_id] ?? ''} onChange={event => { setTextAnswers(previous => ({ ...previous, [question.question_id]: event.target.value })); queueAnswerSave(question.question_id, null, event.target.value) }} placeholder="Enter a number" /></label> : question.question_type === 'multiple_select' ? (question.options ?? []).map((option, optionIndex) => { const selected = (multiAnswers[question.question_id] ?? []).includes(optionIndex); return <label key={optionIndex}><input type="checkbox" checked={selected} onChange={event => { const next = event.target.checked ? [...(multiAnswers[question.question_id] ?? []), optionIndex].sort((a, b) => a - b) : (multiAnswers[question.question_id] ?? []).filter(index => index !== optionIndex); setMultiAnswers(previous => ({ ...previous, [question.question_id]: next })); queueAnswerSave(question.question_id, null, null, next) }} /><span>{option}</span></label> }) : question.question_type !== 'short_answer' ? (question.options ?? []).map((option, optionIndex) => <label key={optionIndex}><input type="radio" name={question.question_id} checked={answers[question.question_id] === optionIndex} onChange={() => { setAnswers(previous => ({ ...previous, [question.question_id]: optionIndex })); queueAnswerSave(question.question_id, optionIndex, null) }} /><span>{option}</span></label>) : <label className="quiz-written-input">Your response<textarea value={textAnswers[question.question_id] ?? ''} maxLength={20000} rows={5} onChange={event => { setTextAnswers(previous => ({ ...previous, [question.question_id]: event.target.value })); queueAnswerSave(question.question_id, null, event.target.value) }} placeholder="Write your response" /></label>}</fieldset>)}<div className="quiz-answer-progress"><span>{answeredQuestionCount} of {safeQuestions.length} questions answered</span><div><i style={{ width: `${safeQuestions.length ? answeredQuestionCount / safeQuestions.length * 100 : 0}%` }} /></div></div><Button disabled={busy || proctorLocked} onClick={() => remainingSeconds === 0 ? void submitAttempt() : setSubmitReviewOpen(true)}><CheckCircle2 size={14} /> {busy ? 'Submitting...' : remainingSeconds === 0 ? 'Submit expired attempt' : 'Submit activity'}</Button></div> : <div className="quiz-card-actions">{inProgress?.proctor_locked_at ? <form className="quiz-inline-unlock" onSubmit={event => { event.preventDefault(); void continueLockedAttempt(quiz,inProgress) }}><span>Locked after {inProgress.proctor_flag_count ?? 3} flags · your saved answers are safe.</span><input aria-label="Teacher continuation code" inputMode="text" autoCapitalize="characters" autoComplete="one-time-code" maxLength={10} value={resumeCode} onChange={event => setResumeCode(event.target.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0,10))} placeholder="10-character teacher code" /><Button size="sm" disabled={resumeCodeBusy || resumeCode.length !== 10}>{resumeCodeBusy ? "Checking..." : "Continue exam"}</Button></form> : inProgress ? <Button id={notificationResumeAttempt === inProgress.id ? `quiz-resume-attempt-${inProgress.id}` : undefined} size="sm" disabled={busy} onClick={() => void beginAttempt(quiz, inProgress)}><RotateCcw size={13} /> Resume attempt</Button> : <Button size="sm" disabled={busy || !canStart} onClick={() => void beginAttempt(quiz)}>{canStart ? 'Start' : new Date(quiz.opens_at).getTime() > clock ? 'Not open yet' : submitted.length >= quiz.attempts_allowed ? 'No attempts remaining' : 'Closed'}</Button>}</div>}</>}</article>
    })}</div>}
    {result && <div className="quiz-result" role="status"><CheckCircle2 size={18} /><div><strong>{result.time_expired ? 'Time expired' : result.status === 'needs_grading' ? 'Submitted · written answers need grading' : result.status === 'expired' ? 'Time expired' : 'Quiz submitted'}</strong><span>Score: {result.score} / {result.max_score}{typeof result.answered === 'number' ? ` · ${result.answered} answered` : ''}{typeof result.pending_manual === 'number' && result.pending_manual > 0 ? ` · ${result.pending_manual} response${result.pending_manual === 1 ? '' : 's'} awaiting grading` : ''}</span></div><button className="icon-button" onClick={() => setResult(null)} aria-label="Dismiss result">x</button></div>}
    {submitReviewOpen && <div className="quiz-submit-review-backdrop"><section className="quiz-submit-review" role="alertdialog" aria-modal="true" aria-labelledby="quiz-submit-review-title"><span className="quiz-submit-review-icon"><CheckCircle2 size={20} /></span><h3 id="quiz-submit-review-title">Submit this assessment?</h3><p>You answered <strong>{answeredQuestionCount} of {safeQuestions.length}</strong> questions. {safeQuestions.length - answeredQuestionCount > 0 ? `${safeQuestions.length - answeredQuestionCount} unanswered question${safeQuestions.length - answeredQuestionCount === 1 ? '' : 's'} will receive no points.` : 'All questions have a response.'} You cannot reopen an attempt after submitting.</p><div><Button type="button" variant="outline" disabled={busy} onClick={() => setSubmitReviewOpen(false)}>Keep working</Button><Button type="button" disabled={busy} onClick={() => void submitAttempt()}>{busy ? 'Submitting...' : 'Submit now'}</Button></div></section></div>}
    {proctorLocked && activeAttempt && !lockoutDismissed && createPortal(<div className="quiz-lockout-overlay" role="alertdialog" aria-modal="true" aria-labelledby="quiz-lockout-title"><section><button type="button" className="quiz-lockout-close" aria-label="Close exam lock notice" onClick={() => setLockoutDismissed(true)}><X size={19} /></button><span className="quiz-pause-icon"><KeyRound size={20} /></span><span className="section-kicker">TEACHER REVIEW REQUIRED</span><h2 id="quiz-lockout-title">Exam temporarily locked</h2><p>Your attempt is locked for teacher review. Your saved answers are preserved. Ask your teacher for a one-time continuation code.</p><form onSubmit={event => { event.preventDefault(); void continueLockedAttempt(activeQuizData!,activeAttempt) }}><label htmlFor="quiz-resume-code">Teacher continuation code</label><div><input id="quiz-resume-code" autoComplete="one-time-code" autoCapitalize="characters" maxLength={10} value={resumeCode} onChange={event => setResumeCode(event.target.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0,10))} placeholder="10-character code" /><Button disabled={resumeCodeBusy || resumeCode.length !== 10}>{resumeCodeBusy ? "Verifying..." : "Continue exam"}</Button></div></form><small>Only the code issued for this attempt will unlock it. Each code expires after 30 minutes and works once.</small></section></div>, document.body)}
    {screenPaused && activeAttempt && !proctorLocked && createPortal(<div className="quiz-pause-overlay" role="alertdialog" aria-modal="true" aria-labelledby="quiz-pause-title"><section><span className="quiz-pause-icon"><Clock3 size={20} /></span><h2 id="quiz-pause-title">Assessment paused</h2><p>Warning {Math.max(activeAttempt.proctor_flag_count ?? 0, focusLossCount)} of 3. You left the assessment screen; questions stay covered until you return. Your timer continues while away, and saved answers remain available.</p><Button type="button" onClick={() => setScreenPaused(false)}>Return to assessment</Button></section></div>, document.body)}
    {copyQuestion && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setCopyQuestion(null) }}><section className="classwork-modal question-copy-modal" role="dialog" aria-modal="true" aria-labelledby="question-copy-title"><div className="classwork-modal-heading"><div><span className="section-kicker">QUESTION BANK</span><h2 id="question-copy-title">Copy to another class</h2></div><button type="button" className="icon-button" aria-label="Close copy question dialog" disabled={busy} onClick={() => setCopyQuestion(null)}>x</button></div><p>This creates an independent copy, including its answer key. Existing quizzes and exams are not changed.</p><label>Destination class<select value={copyTargetId} onChange={event => setCopyTargetId(event.target.value)} disabled={busy}><option value="">Choose a class</option>{copyTargets.map(target => <option key={target.id} value={target.id}>{target.name}{target.section ? ` · ${target.section}` : ''}</option>)}</select></label><p className="question-copy-note">The copy starts under General. You can assign a topic and edit it in the destination class.</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setCopyQuestion(null)}>Cancel</Button><Button type="button" disabled={busy || !copyTargetId} onClick={() => void copyQuestionToClass()}><ArrowRight size={14} /> {busy ? 'Copying...' : 'Copy question'}</Button></div></section></div>, document.body)}
    {draftToDiscard && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setDraftToDiscard(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-draft-title"><div className="classwork-modal-heading"><div><span className="section-kicker">ASSESSMENT DRAFT</span><h2 id="discard-draft-title">Discard this draft?</h2></div><button type="button" className="icon-button" aria-label="Close discard draft confirmation" disabled={busy} onClick={() => setDraftToDiscard(null)}>x</button></div><p><strong>{draftToDiscard.title}</strong> and its draft settings will be permanently deleted. Students cannot see drafts, and this action cannot be undone.</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setDraftToDiscard(null)}>Keep draft</Button><Button type="button" disabled={busy} onClick={() => void discardDraft(draftToDiscard)}><Trash2 size={14} /> {busy ? 'Discarding...' : 'Discard draft'}</Button></div></section></div>, document.body)}
    {quizConfirmation && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setQuizConfirmation(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="quiz-action-confirm-title"><div className="classwork-modal-heading"><div><span className="section-kicker">ASSESSMENT CONTROLS</span><h2 id="quiz-action-confirm-title">{quizConfirmation.kind === 'archive' ? quizConfirmation.quiz.archived_at ? 'Reopen this assessment?' : 'Close this assessment?' : quizConfirmation.quiz.results_released_at ? 'Hide answer reviews?' : 'Release answer reviews?'}</h2></div><button type="button" className="icon-button" aria-label="Close assessment confirmation" disabled={busy} onClick={() => setQuizConfirmation(null)}>x</button></div><p><strong>{quizConfirmation.quiz.title}</strong>{quizConfirmation.kind === 'archive' ? quizConfirmation.quiz.archived_at ? ' will accept new attempts again, subject to its schedule and attempt limit.' : ' will stop accepting new attempts. Existing attempts and results will remain available.' : quizConfirmation.quiz.results_released_at ? ' answer reviews will be hidden from students until you release them again.' : ' answer reviews will become visible to students with completed attempts, including correct answers and accepted responses.'}</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setQuizConfirmation(null)}>Cancel</Button><Button type="button" disabled={busy} onClick={() => quizConfirmation.kind === 'archive' ? void setQuizArchived(quizConfirmation.quiz) : void setQuizResultsReleased(quizConfirmation.quiz)}>{busy ? 'Saving...' : quizConfirmation.kind === 'archive' ? quizConfirmation.quiz.archived_at ? 'Reopen assessment' : 'Close assessment' : quizConfirmation.quiz.results_released_at ? 'Hide reviews' : 'Release reviews'}</Button></div></section></div>, document.body)}
    {codeToReplace && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setCodeToReplace(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="replace-access-code-title"><div className="classwork-modal-heading"><div><span className="section-kicker">EXAM ACCESS</span><h2 id="replace-access-code-title">Replace this code?</h2></div><button type="button" className="icon-button" aria-label="Close code replacement confirmation" disabled={busy} onClick={() => setCodeToReplace(null)}>x</button></div><p>The current code for <strong>{codeToReplace.studentName}</strong> in <strong>{codeToReplace.quizTitle}</strong> will stop working immediately. Share the replacement code with the student.</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setCodeToReplace(null)}>Keep current code</Button><Button type="button" disabled={busy} onClick={() => { const attemptId = codeToReplace.attemptId; setCodeToReplace(null); void issueAccessCode('attempt', attemptId) }}><KeyRound size={14} /> {busy ? 'Replacing...' : 'Replace code'}</Button></div></section></div>, document.body)}
  </section>
}
