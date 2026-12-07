import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, CheckCircle2, CircleHelp, Clock3, Plus, RotateCcw, Send, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'

type Topic = { id: string; name: string }
type Question = { id: string; class_id: string; topic_id: string | null; author_id: string; question_type: 'multiple_choice' | 'true_false' | 'short_answer'; prompt: string; options: string[] | null; answer_index: number | null; explanation: string; expected_response: string; points: number }
type GradingPeriod = { period_id: string; name: string; sequence: number }
type Quiz = { id: string; class_id: string; activity_type: 'quiz' | 'exam'; topic_id: string | null; grading_period_id: string | null; author_id: string; title: string; instructions: string; opens_at: string; closes_at: string; time_limit_minutes: number; attempts_allowed: number; shuffle_questions: boolean; published_at: string | null; archived_at: string | null }
type Attempt = { id: string; quiz_id: string; student_id: string; attempt_number: number; status: 'in_progress' | 'needs_grading' | 'submitted' | 'expired'; started_at: string; ends_at: string; submitted_at: string | null; score: number | null; max_score: number; time_expired: boolean }
type StudentProfile = { id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null }
type SafeQuestion = { question_id: string; question_type: 'multiple_choice' | 'true_false' | 'short_answer'; prompt: string; options: string[] | null; points: number; position: number; selected_index: number | null; response_text: string | null }
type SubmitResult = { status: 'submitted' | 'needs_grading' | 'expired'; score: number; max_score: number; answered?: number; pending_manual?: number; time_expired?: boolean }
type TeacherResponse = { id: string; attempt_id: string; question_id: string; prompt: string; expected_response: string; response_text: string; selected_index: number | null; is_correct: boolean | null; points_awarded: number | null; manual_points_awarded: number | null; teacher_feedback: string | null; max_points: number }
type StudentResponse = { question_id: string; prompt: string; response_text: string; points: number; awarded_points: number | null; feedback: string | null }
const questionFields = 'id,class_id,topic_id,author_id,question_type,prompt,options,answer_index,explanation,expected_response,points'
const quizFields = 'id,class_id,activity_type,topic_id,grading_period_id,author_id,title,instructions,opens_at,closes_at,time_limit_minutes,attempts_allowed,shuffle_questions,published_at,archived_at'
const attemptFields = 'id,quiz_id,student_id,attempt_number,status,started_at,ends_at,submitted_at,score,max_score,time_expired'
const localDateTime = (value: Date) => new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

export function QuizzesPanel({ classId, userId, topics, canManage }: { classId: string; userId: string; topics: Topic[]; canManage: boolean }) {
  const [questions, setQuestions] = useState<Question[]>([])
  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [periods, setPeriods] = useState<GradingPeriod[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [students, setStudents] = useState<StudentProfile[]>([])
  const [teacherResponses, setTeacherResponses] = useState<TeacherResponse[]>([])
  const [studentResponses, setStudentResponses] = useState<Record<string, StudentResponse[]>>({})
  const [activeQuiz, setActiveQuiz] = useState('')
  const [activeAttempt, setActiveAttempt] = useState<Attempt | null>(null)
  const [safeQuestions, setSafeQuestions] = useState<SafeQuestion[]>([])
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({})
  const [questionType, setQuestionType] = useState<'multiple_choice' | 'true_false' | 'short_answer'>('multiple_choice')
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<SubmitResult | null>(null)
  const [saveStates, setSaveStates] = useState<Record<string, 'saving' | 'saved' | 'error'>>({})
  const [clock, setClock] = useState(Date.now())
  const remainingSeconds = activeAttempt ? Math.max(0, Math.ceil((new Date(activeAttempt.ends_at).getTime() - clock) / 1000)) : 0
  const saveTimers = useRef(new Map<string, number>())
  const dirtyAnswers = useRef(new Map<string, { version: number; selected_index?: number; response_text?: string }>() )
  const saveQueues = useRef(new Map<string, Promise<unknown>>())
  const saveVersion = useRef(0)

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    const client = supabase
    const [quizResult, questionResult, periodResult] = await Promise.all([
      client.from('quizzes').select(quizFields).eq('class_id', classId).is('archived_at', null).order('opens_at'),
      canManage ? client.from('question_bank').select(questionFields).eq('class_id', classId).order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
      client.rpc('get_class_grading_periods', { target_class: classId }),
    ])
    if (quizResult.error) setError(quizResult.error.message)
    if (questionResult.error) setError(questionResult.error.message)
    if (periodResult.error) setError(periodResult.error.message)
    setPeriods((periodResult.data ?? []) as GradingPeriod[])
    const quizRows = (quizResult.data ?? []) as Quiz[]
    setQuizzes(quizRows)
    setQuestions((questionResult.data ?? []) as Question[])
    if (quizRows.length) {
      const { error: expiryError } = await client.rpc('finalize_expired_quiz_attempts', { target_class: classId })
      if (expiryError) setError(expiryError.message)
      let attemptQuery = client.from('quiz_attempts').select(attemptFields).in('quiz_id', quizRows.map(quiz => quiz.id)).order('attempt_number', { ascending: false })
      if (!canManage) attemptQuery = attemptQuery.eq('student_id', userId)
      const { data, error: attemptError } = await attemptQuery
      if (attemptError) setError(attemptError.message)
      const attemptRows = (data ?? []) as Attempt[]
      setAttempts(attemptRows)
      if (canManage) {
        const attemptIds = attemptRows.filter(attempt => attempt.status === 'needs_grading' || attempt.status === 'submitted').map(attempt => attempt.id)
        if (attemptIds.length) {
          const { data: answerRows, error: answerError } = await client.from('quiz_attempt_answers').select('id,attempt_id,question_id,response_text,selected_index,is_correct,points_awarded,manual_points_awarded,teacher_feedback').in('attempt_id', attemptIds)
          if (answerError) setError(answerError.message)
          const rawAnswers = (answerRows ?? []) as Omit<TeacherResponse, 'prompt' | 'max_points'>[]
          const qIds = [...new Set(rawAnswers.map(answer => answer.question_id))]
          const prompts = new Map((questionResult.data ?? []).map((question: Record<string, unknown>) => [String(question.id), question]))
          if (qIds.length) {
            const { data: bankRows, error: bankError } = await client.from('question_bank').select('id,prompt,points,expected_response').in('id', qIds)
            if (bankError) setError(bankError.message)
            for (const row of bankRows ?? []) prompts.set(row.id, row)
          }
          setTeacherResponses(rawAnswers.filter(answer => answer.response_text !== null).map(answer => {
            const question = prompts.get(answer.question_id) as { prompt?: string; points?: number; expected_response?: string } | undefined
            return { ...answer, response_text: answer.response_text ?? '', prompt: question?.prompt ?? 'Written response', expected_response: question?.expected_response ?? '', max_points: question?.points ?? 0 }
          }))
        } else setTeacherResponses([])
        setStudentResponses({})
      } else {
        setTeacherResponses([])
        const graded = attemptRows.filter(attempt => attempt.status === 'needs_grading' || attempt.status === 'submitted')
        const feedbackRows = await Promise.all(graded.map(async attempt => {
          const { data: feedbackData } = await client.rpc('get_student_quiz_written_feedback', { target_attempt: attempt.id })
          return [attempt.id, (feedbackData ?? []) as StudentResponse[]] as const
        }))
        setStudentResponses(Object.fromEntries(feedbackRows))
      }
      const studentIds = [...new Set(attemptRows.map(attempt => attempt.student_id))]
      if (canManage && studentIds.length) {
        const { data: profileData, error: profileError } = await client.from('profiles').select('id,first_name,middle_name,last_name,student_number').in('id', studentIds)
        if (profileError) setError(profileError.message)
        setStudents((profileData ?? []) as StudentProfile[])
      } else setStudents([])
    } else { setAttempts([]); setStudents([]) }
    setLoading(false)
  }, [canManage, classId, userId])
  useEffect(() => { void load() }, [load])
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  useEffect(() => () => {
    for (const timer of saveTimers.current.values()) window.clearTimeout(timer)
    saveTimers.current.clear()
    const attemptId = activeAttempt?.id
    if (!attemptId || !supabase) return
    const client = supabase
    for (const [questionId, answer] of dirtyAnswers.current.entries()) {
      const queued = saveQueues.current.get(questionId) ?? Promise.resolve()
      void queued.catch(() => undefined).then(() => client.rpc('save_quiz_attempt_answer', {
        target_attempt: attemptId,
        target_question: questionId,
        selected_choice: answer.selected_index ?? null,
        written_response: answer.response_text ?? null,
      }))
    }
  }, [activeAttempt?.id])

  const addQuestion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const prompt = String(form.get('prompt') ?? '').trim()
    const type = String(form.get('question_type') ?? 'multiple_choice') as 'multiple_choice' | 'true_false' | 'short_answer'
    const choices = String(form.get('options') ?? '').split('\n').map(value => value.trim()).filter(Boolean)
    const answerIndex = Number(form.get(type === 'true_false' ? 'true_false_answer' : 'answer_index'))
    const options = type === 'multiple_choice' ? choices : type === 'true_false' ? ['True', 'False'] : null
    const points = Number(form.get('points'))
    if (!prompt || (type === 'multiple_choice' && (choices.length < 2 || choices.length > 6 || !Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= choices.length)) || (type === 'true_false' && ![0, 1].includes(answerIndex)) || !Number.isFinite(points) || points <= 0) { setError('Check the question, correct answer, and points. Multiple-choice questions need 2 to 6 choices.'); return }
    setBusy(true); setError(''); setNotice('')
    const { error: insertError } = await supabase.from('question_bank').insert({ class_id: classId, topic_id: String(form.get('topic_id') ?? '') || null, author_id: userId, question_type: type, prompt, options, answer_index: options ? answerIndex : null, explanation: String(form.get('explanation') ?? '').trim(), expected_response: String(form.get('expected_response') ?? '').trim(), points })
    setBusy(false)
    if (insertError) setError(insertError.message)
    else { formElement.reset(); setQuestionType('multiple_choice'); setNotice('Question saved to this class question bank.'); await load() }
  }

  const createQuiz = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const title = String(form.get('title') ?? '').trim()
    const opensAt = new Date(String(form.get('opens_at') ?? ''))
    const closesAt = new Date(String(form.get('closes_at') ?? ''))
    if (!title || selectedQuestions.length === 0 || !Number.isFinite(opensAt.getTime()) || !Number.isFinite(closesAt.getTime()) || closesAt <= opensAt) { setError('Add a title, select at least one question, and set a closing time after the opening time.'); return }
    setBusy(true); setError(''); setNotice('')
    const { data, error: quizError } = await supabase.from('quizzes').insert({ class_id: classId, activity_type: String(form.get('activity_type') ?? 'quiz'), topic_id: String(form.get('topic_id') ?? '') || null, grading_period_id: String(form.get('grading_period_id') ?? '') || null, author_id: userId, title, instructions: String(form.get('instructions') ?? ''), opens_at: opensAt.toISOString(), closes_at: closesAt.toISOString(), time_limit_minutes: Number(form.get('time_limit_minutes')), attempts_allowed: Number(form.get('attempts_allowed')), shuffle_questions: form.get('shuffle_questions') === 'on', published_at: null }).select('id').single()
    if (quizError || !data) { setBusy(false); setError(quizError?.message ?? 'Quiz could not be created.'); return }
    const links = selectedQuestions.map((questionId, position) => { const question = questions.find(row => row.id === questionId); return { quiz_id: data.id, question_id: questionId, question_type: question?.question_type ?? 'multiple_choice', position, points: question?.points ?? 1 } })
    const { error: linkError } = await supabase.from('quiz_questions').insert(links)
    if (linkError) { setBusy(false); setError(`Quiz draft was saved, but its questions could not be added: ${linkError.message}`); return }
    const { error: publishError } = await supabase.from('quizzes').update({ published_at: new Date().toISOString() }).eq('id', data.id)
    setBusy(false)
    if (publishError) setError(`Quiz was saved, but could not be published: ${publishError.message}`)
    else { formElement.reset(); setSelectedQuestions([]); setNotice('Quiz published.'); await load() }
  }

  const beginAttempt = async (quiz: Quiz, existing?: Attempt) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice(''); setResult(null); setAnswers({}); setTextAnswers({})
    let attempt = existing
    if (!attempt) {
      const { data, error: startError } = await supabase.rpc('start_quiz_attempt', { target_quiz: quiz.id })
      if (startError) { setBusy(false); setError(startError.message); return }
      const startData = data as { attempt_id: string; ends_at: string; attempt_number: number; max_score: number }
      attempt = { id: startData.attempt_id, quiz_id: quiz.id, student_id: userId, attempt_number: startData.attempt_number, status: 'in_progress', started_at: new Date().toISOString(), ends_at: startData.ends_at, submitted_at: null, score: null, max_score: Number(startData.max_score), time_expired: false }
    }
    const { data: questionData, error: questionsError } = await supabase.rpc('get_quiz_attempt_questions', { target_attempt: attempt.id })
    setBusy(false)
    if (questionsError) { setError(questionsError.message); await load(); return }
    for (const timer of saveTimers.current.values()) window.clearTimeout(timer)
    saveTimers.current.clear(); dirtyAnswers.current.clear(); setSaveStates({})
    const restored = (questionData ?? []) as SafeQuestion[]
    setActiveQuiz(quiz.id); setActiveAttempt(attempt); setSafeQuestions(restored)
    setAnswers(Object.fromEntries(restored.filter(question => question.selected_index !== null).map(question => [question.question_id, question.selected_index as number])))
    setTextAnswers(Object.fromEntries(restored.filter(question => question.response_text).map(question => [question.question_id, question.response_text as string])))
  }

  const queueAnswerSave = (questionId: string, selectedIndex: number | null, responseText: string | null) => {
    if (!supabase || !activeAttempt) return
    const client = supabase
    const version = ++saveVersion.current
    dirtyAnswers.current.set(questionId, { version, selected_index: selectedIndex ?? undefined, response_text: responseText ?? undefined })
    setSaveStates(previous => ({ ...previous, [questionId]: 'saving' }))
    const oldTimer = saveTimers.current.get(questionId)
    if (oldTimer) window.clearTimeout(oldTimer)
    const timer = window.setTimeout(async () => {
      const previous = saveQueues.current.get(questionId) ?? Promise.resolve()
      const request = previous.catch(() => undefined).then(() => client.rpc('save_quiz_attempt_answer', { target_attempt: activeAttempt.id, target_question: questionId, selected_choice: selectedIndex, written_response: responseText }))
      saveQueues.current.set(questionId, request)
      const { error: saveError } = await request as { error: { message: string } | null }
      if (saveQueues.current.get(questionId) === request) saveQueues.current.delete(questionId)
      if (saveError) { setSaveStates(previous => ({ ...previous, [questionId]: 'error' })); setError(`Answer not saved yet: ${saveError.message}`); return }
      if (dirtyAnswers.current.get(questionId)?.version === version) {
        dirtyAnswers.current.delete(questionId)
        setSaveStates(previous => ({ ...previous, [questionId]: 'saved' }))
      }
    }, 550)
    saveTimers.current.set(questionId, timer)
  }

  const submitAttempt = async () => {
    if (!supabase || !activeAttempt) return
    const client = supabase
    setBusy(true); setError('')
    if (remainingSeconds > 0 && dirtyAnswers.current.size) {
      for (const timer of saveTimers.current.values()) window.clearTimeout(timer)
      saveTimers.current.clear()
      const pending = [...dirtyAnswers.current.entries()]
      await Promise.all(pending.map(([questionId]) => saveQueues.current.get(questionId)?.catch(() => undefined)))
      const saved = await Promise.all(pending.map(async ([questionId, answer]) => {
        const { error: saveError } = await client.rpc('save_quiz_attempt_answer', { target_attempt: activeAttempt.id, target_question: questionId, selected_choice: answer.selected_index ?? null, written_response: answer.response_text ?? null })
        return { questionId, version: answer.version, error: saveError }
      }))
      const failedSave = saved.find(item => item.error)
      if (failedSave?.error) { setBusy(false); setError(`Answer not saved: ${failedSave.error.message}`); setSaveStates(previous => ({ ...previous, [failedSave.questionId]: 'error' })); return }
      for (const item of saved) if (dirtyAnswers.current.get(item.questionId)?.version === item.version) dirtyAnswers.current.delete(item.questionId)
      setSaveStates(previous => Object.fromEntries(Object.entries(previous).map(([id, state]) => [id, dirtyAnswers.current.has(id) ? state : 'saved'])))
    }
    const { data, error: submitError } = await client.rpc('submit_quiz_attempt', { target_attempt: activeAttempt.id, submitted_answers: [] })
    setBusy(false)
    if (submitError) { setError(submitError.message); return }
    for (const timer of saveTimers.current.values()) window.clearTimeout(timer)
    saveTimers.current.clear(); dirtyAnswers.current.clear()
    setResult(data as SubmitResult); setActiveAttempt(null); setActiveQuiz(''); setSafeQuestions([]); setSaveStates({}); await load()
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

  const gradeResponse = async (event: FormEvent<HTMLFormElement>, response: TeacherResponse) => {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const score = Number(form.get('score'))
    if (!Number.isFinite(score) || score < 0 || score > response.max_points) { setError(`Score must be between zero and ${response.max_points}.`); return }
    setBusy(true); setError('')
    const { error: gradeError } = await supabase.rpc('grade_quiz_written_response', { target_answer: response.id, awarded_score: score, teacher_feedback: String(form.get('feedback') ?? '') })
    setBusy(false)
    if (gradeError) setError(gradeError.message); else { setNotice('Written response graded.'); await load() }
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
  const periodName = (id: string | null) => periods.find(period => period.period_id === id)?.name ?? 'No grading period'
  const studentName = (id: string) => { const student = students.find(row => row.id === id); return student ? [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ') : 'Student' }
  const attemptsForQuiz = (quizId: string) => attempts.filter(attempt => attempt.quiz_id === quizId).sort((a, b) => b.attempt_number - a.attempt_number)
  const activeQuizData = quizzes.find(quiz => quiz.id === activeQuiz)
  const manageableQuestions = useMemo(() => questions, [questions])

  return <section className="assignments-panel quizzes-panel">
    <div className="classwork-header"><div><div className="eyebrow eyebrow-dark">QUIZZES & EXAMS</div><h2>Quizzes and exams</h2><p>{canManage ? 'Build a class question bank and publish timed quizzes or objective exams.' : 'Take available quizzes and exams, then review your attempt scores.'}</p></div><div className="classwork-count">{quizzes.filter(quiz => quiz.published_at).length} published</div></div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {canManage && <>
      <form className="panel material-form" onSubmit={addQuestion}><div className="admin-heading"><div className="panel-mark"><CircleHelp size={17} /></div><div><span className="section-kicker">QUESTION BANK</span><h2>Add a question</h2></div></div><div className="material-form-grid"><label>Question type<select name="question_type" value={questionType} onChange={event => setQuestionType(event.target.value as 'multiple_choice' | 'true_false' | 'short_answer')}><option value="multiple_choice">Multiple choice</option><option value="true_false">True or false</option><option value="short_answer">Written response</option></select></label><label>Topic<select name="topic_id" defaultValue=""><option value="">General</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label><label>Points<input name="points" type="number" min="0.01" step="0.01" defaultValue="1" required /></label><label className="quiz-question-wide">Question<textarea name="prompt" rows={2} maxLength={8000} required placeholder="Write the question" /></label>{questionType === 'multiple_choice' ? <><label className="quiz-question-wide">Choices, one per line<textarea name="options" rows={4} maxLength={3000} required placeholder={'First choice\nSecond choice\nThird choice'} /></label><label>Correct choice<select name="answer_index" defaultValue="0"><option value="0">Choice 1</option><option value="1">Choice 2</option><option value="2">Choice 3</option><option value="3">Choice 4</option><option value="4">Choice 5</option><option value="5">Choice 6</option></select></label><label>Explanation (optional)<input name="explanation" maxLength={4000} placeholder="Shown to teachers" /></label></> : questionType === 'true_false' ? <><label>Correct answer<select name="true_false_answer" defaultValue="0"><option value="0">True</option><option value="1">False</option></select></label><label>Explanation (optional)<input name="explanation" maxLength={4000} placeholder="Shown to teachers" /></label></> : <label className="quiz-question-wide">Expected response or grading notes<textarea name="expected_response" rows={3} maxLength={4000} placeholder="Private notes to help the teacher grade consistently" /></label>}</div><div className="material-form-actions"><Button disabled={busy}><Plus size={14} /> Save question</Button><span>Answer keys and grading notes stay private.</span></div></form>
      {manageableQuestions.length > 0 && <div className="question-bank-list"><h3>Question bank <span>{questions.length}</span></h3>{questions.map(question => <article className="question-bank-row" key={question.id}><div><strong>{question.prompt}</strong><span>{topicName(question.topic_id)} · {question.question_type === 'short_answer' ? 'Written response' : question.question_type === 'true_false' ? 'True or false' : `${question.options?.length ?? 0} choices`} · {question.points} points</span></div><button className="icon-button" disabled={busy} aria-label="Delete question" onClick={() => void deleteQuestion(question)}>×</button></article>)}</div>}
      <form className="panel material-form quiz-create-form" onSubmit={createQuiz}><div className="admin-heading"><div className="panel-mark"><Clock3 size={17} /></div><div><span className="section-kicker">TEACHER TOOLS</span><h2>Publish a timed quiz or exam</h2></div></div><div className="material-form-grid"><label>Activity type<select name="activity_type" defaultValue="quiz"><option value="quiz">Quiz</option><option value="exam">Examination</option></select></label><label>Title<input name="title" maxLength={180} required placeholder="Unit 1 check-in" /></label><label>Topic<select name="topic_id" defaultValue=""><option value="">General</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label><label>Grading period<select name="grading_period_id" defaultValue=""><option value="">No grading period</option>{periods.map(period => <option key={period.period_id} value={period.period_id}>{period.sequence}. {period.name}</option>)}</select></label><label>Opens at<input name="opens_at" type="datetime-local" defaultValue={localDateTime(new Date())} required /></label><label>Closes at<input name="closes_at" type="datetime-local" defaultValue={localDateTime(new Date(Date.now() + 7 * 86400000))} required /></label><label>Time limit (minutes)<input name="time_limit_minutes" type="number" min="1" max="180" defaultValue="30" required /></label><label>Attempts allowed<input name="attempts_allowed" type="number" min="1" max="10" defaultValue="1" required /></label><label className="assignment-checkbox"><input name="shuffle_questions" type="checkbox" /> Shuffle question order for each attempt</label></div><label className="material-description-label">Instructions<textarea name="instructions" rows={2} maxLength={10000} placeholder="Optional directions" /></label><div className="quiz-question-picker"><strong>Select questions · {selectedQuestions.length} selected</strong>{questions.length === 0 ? <p>Add questions to the bank first.</p> : questions.map(question => <label key={question.id}><input type="checkbox" checked={selectedQuestions.includes(question.id)} onChange={() => toggleQuestion(question.id)} /><span>{question.prompt}</span><small>{question.points} pts</small></label>)}</div>{selectedQuestions.length > 0 && <div className="quiz-selected-order"><div className="quiz-selected-order-heading"><strong>Question order</strong><span>Used when shuffling is off</span></div>{selectedQuestions.map((id, index) => { const question = questions.find(row => row.id === id); if (!question) return null; return <div className="quiz-selected-order-row" key={id}><span className="quiz-selected-order-number">{index + 1}</span><span className="quiz-selected-order-prompt">{question.prompt}</span><small>{question.points} pts</small><div className="quiz-selected-order-actions"><button type="button" className="icon-button" aria-label={`Move question ${index + 1} up`} disabled={index === 0} onClick={() => moveSelectedQuestion(id, -1)}><ArrowUp size={14} /></button><button type="button" className="icon-button" aria-label={`Move question ${index + 1} down`} disabled={index === selectedQuestions.length - 1} onClick={() => moveSelectedQuestion(id, 1)}><ArrowDown size={14} /></button><button type="button" className="icon-button" aria-label={`Remove question ${index + 1}`} onClick={() => toggleQuestion(id)}><X size={14} /></button></div></div> })}</div>}<div className="material-form-actions"><Button disabled={busy || questions.length === 0}><Send size={14} /> {busy ? 'Publishing…' : 'Publish activity'}</Button><span>Availability, timing, and scoring are checked by Supabase.</span></div></form>
    </>}
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading quizzes…</p></div> : quizzes.filter(quiz => canManage || quiz.published_at).length === 0 ? <div className="empty-state"><div className="empty-icon"><CircleHelp size={20} /></div><h2>No quizzes yet</h2><p>{canManage ? 'Add questions above, then publish a quiz.' : 'Your teacher has not published a quiz yet.'}</p></div> : <div className="quiz-list">{quizzes.filter(quiz => canManage || quiz.published_at).map(quiz => {
      const quizAttempts = attemptsForQuiz(quiz.id)
      const inProgress = quizAttempts.find(attempt => attempt.status === 'in_progress')
      const submitted = quizAttempts.filter(attempt => attempt.status !== 'in_progress')
      const canStart = new Date(quiz.opens_at).getTime() <= clock && new Date(quiz.closes_at).getTime() > clock && submitted.length < quiz.attempts_allowed && !inProgress
      return <article className="quiz-card" key={quiz.id}><div className="quiz-card-heading"><div><span className="section-kicker">{quiz.activity_type === 'exam' ? 'EXAMINATION' : 'QUIZ'} · {topicName(quiz.topic_id)} · {periodName(quiz.grading_period_id)}</span><h3>{quiz.title}</h3></div><span className="quiz-time-limit"><Clock3 size={13} /> {quiz.time_limit_minutes} min</span></div>{quiz.instructions && <p>{quiz.instructions}</p>}<div className="quiz-card-meta"><span>Opens {new Date(quiz.opens_at).toLocaleString()}</span><span>Closes {new Date(quiz.closes_at).toLocaleString()}</span></div>{canManage ? <div className="quiz-teacher-results"><strong>{quizAttempts.length} {quizAttempts.length === 1 ? 'attempt' : 'attempts'}</strong>{quizAttempts.length > 0 && quizAttempts.map(attempt => <div className="quiz-teacher-attempt" key={attempt.id}><div className="quiz-teacher-result-row"><span>{studentName(attempt.student_id)}{students.find(student => student.id === attempt.student_id)?.student_number ? ` · ID ${students.find(student => student.id === attempt.student_id)?.student_number}` : ''} · attempt {attempt.attempt_number}</span>{attempt.time_expired && attempt.status !== 'expired' && <em className="quiz-time-expired">Timed out</em>}<small>{attempt.status === 'in_progress' ? 'In progress' : attempt.status === 'expired' ? 'Expired' : attempt.status === 'needs_grading' ? `Pending written grading · ${attempt.score}/${attempt.max_score}` : `${attempt.score}/${attempt.max_score}`}</small></div>{teacherResponses.filter(response => response.attempt_id === attempt.id).map(response => <article className="quiz-written-response" key={response.id}><strong>{response.prompt} · {response.max_points} pts</strong>{response.expected_response && <small className="quiz-marking-note">Teacher notes: {response.expected_response}</small>}<p>{response.response_text}</p><form className="quiz-grade-written" onSubmit={event => void gradeResponse(event, response)}><label>Score<input name="score" type="number" min="0" max={response.max_points} step="0.01" defaultValue={response.manual_points_awarded ?? ''} required /></label><label>Feedback<textarea name="feedback" rows={2} maxLength={10000} defaultValue={response.teacher_feedback ?? ''} placeholder="Optional feedback" /></label><Button size="sm" disabled={busy}>{response.manual_points_awarded === null ? 'Grade response' : 'Update grade'}</Button></form></article>)}</div>)}</div> : <><div className="quiz-attempt-history">{submitted.map(attempt => <div className="quiz-student-attempt" key={attempt.id}><span>Attempt {attempt.attempt_number}: {attempt.time_expired && attempt.status !== 'expired' ? 'Timed out - ' : ''}{attempt.status === 'expired' ? 'Time expired' : attempt.status === 'needs_grading' ? `Awaiting written grading · ${attempt.score}/${attempt.max_score} so far` : `${attempt.score}/${attempt.max_score}`}</span>{(studentResponses[attempt.id] ?? []).map(response => <div className="quiz-student-feedback" key={response.question_id}><strong>{response.prompt}</strong><p>{response.response_text}</p>{response.awarded_points === null ? <small>Waiting for teacher feedback</small> : <><small>{response.awarded_points} / {response.points} points</small>{response.feedback && <p>{response.feedback}</p>}</>}</div>)}</div>)}</div>{inProgress && <div className="quiz-attempt-history"><span>Attempt {inProgress.attempt_number} is in progress · ends {new Date(inProgress.ends_at).toLocaleTimeString()}</span></div>}{activeQuiz === quiz.id && activeAttempt ? <div className="quiz-taking"><div className={`quiz-countdown ${remainingSeconds < 60 ? 'urgent' : ''}`}><Clock3 size={14} /> {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')} remaining</div><div className="quiz-save-status">{Object.values(saveStates).includes('error') ? 'Some answers need saving; submit will retry.' : Object.values(saveStates).includes('saving') ? 'Saving answers…' : 'Answers save automatically'}</div>{activeQuizData?.instructions && <p className="quiz-instructions">{activeQuizData.instructions}</p>}{safeQuestions.map((question, index) => <fieldset className="quiz-question" key={question.question_id} disabled={busy}><legend>{index + 1}. {question.prompt} <small>{question.points} pts</small></legend>{question.question_type !== 'short_answer' ? (question.options ?? []).map((option, optionIndex) => <label key={optionIndex}><input type="radio" name={question.question_id} checked={answers[question.question_id] === optionIndex} onChange={() => { setAnswers(previous => ({ ...previous, [question.question_id]: optionIndex })); queueAnswerSave(question.question_id, optionIndex, null) }} /><span>{option}</span></label>) : <label className="quiz-written-input">Your response<textarea value={textAnswers[question.question_id] ?? ''} maxLength={20000} rows={5} onChange={event => { setTextAnswers(previous => ({ ...previous, [question.question_id]: event.target.value })); queueAnswerSave(question.question_id, null, event.target.value) }} placeholder="Write your response" /></label>}</fieldset>)}<Button disabled={busy} onClick={() => void submitAttempt()}><CheckCircle2 size={14} /> {busy ? 'Submitting…' : remainingSeconds === 0 ? 'Submit expired attempt' : 'Submit activity'}</Button></div> : <div className="quiz-card-actions">{inProgress ? <Button size="sm" disabled={busy} onClick={() => void beginAttempt(quiz, inProgress)}><RotateCcw size={13} /> Resume attempt</Button> : <Button size="sm" disabled={busy || !canStart} onClick={() => void beginAttempt(quiz)}>{canStart ? 'Start' : new Date(quiz.opens_at).getTime() > clock ? 'Not open yet' : submitted.length >= quiz.attempts_allowed ? 'No attempts remaining' : 'Closed'}</Button>}</div>}</>}</article>
    })}</div>}
    {result && <div className="quiz-result" role="status"><CheckCircle2 size={18} /><div><strong>{result.time_expired ? 'Time expired' : result.status === 'needs_grading' ? 'Submitted · written answers need grading' : result.status === 'expired' ? 'Time expired' : 'Quiz submitted'}</strong><span>Score: {result.score} / {result.max_score}{typeof result.answered === 'number' ? ` · ${result.answered} answered` : ''}{typeof result.pending_manual === 'number' && result.pending_manual > 0 ? ` · ${result.pending_manual} response${result.pending_manual === 1 ? '' : 's'} awaiting grading` : ''}</span></div><button className="icon-button" onClick={() => setResult(null)} aria-label="Dismiss result">×</button></div>}
  </section>
}
