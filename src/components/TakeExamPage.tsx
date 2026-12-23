import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpenCheck, CalendarClock, ClipboardCheck, KeyRound, LoaderCircle, RefreshCw, Search, Send } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import '../styles-exam.css'

type Exam = { id: string; class_id: string; class_name?: string; section?: string | null; subject_name?: string | null; title: string; opens_at: string; closes_at: string; time_limit_minutes: number; archived_at: string | null }
type RequestRow = { id: string; quiz_id: string; reason: string; status: 'pending' | 'code_issued' | 'declined' | 'completed'; created_at: string }

export function TakeExamPage({ userId }: { userId: string }) {
  const navigate = useNavigate()
  const [exams, setExams] = useState<Exam[]>([])
  const [attemptedIds, setAttemptedIds] = useState<string[]>([])
  const [requests, setRequests] = useState<RequestRow[]>([])
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [code, setCode] = useState('')
  const [examSearch, setExamSearch] = useState('')
  const [clock, setClock] = useState(() => Date.now())
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [hasEnrolledClasses, setHasEnrolledClasses] = useState(false)
  const [busyKey, setBusyKey] = useState('')
  const busyKeyRef = useRef('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const loadSequence = useRef(0)

  useEffect(() => {
    const refreshClock = () => setClock(Date.now())
    const timer = window.setInterval(refreshClock, 15_000)
    window.addEventListener('pageshow', refreshClock)
    document.addEventListener('visibilitychange', refreshClock)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pageshow', refreshClock)
      document.removeEventListener('visibilitychange', refreshClock)
    }
  }, [])

  const load = useCallback(async (quiet = false) => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    if (!supabase) { setLoading(false); setRefreshing(false); setError('Quorvia is not connected to the school workspace.'); return }
    if (!quiet) setLoading(true)
    else setRefreshing(true)
    try {
    const { data: enrollmentRows, error: enrollmentError } = await supabase.from('class_enrollments').select('class_id').eq('student_id', userId).eq('status', 'enrolled')
    if (!isLatest()) return
    if (enrollmentError) { setError('Could not load your class access. Check your connection and refresh this page.'); setLoading(false); return }
    const classIds = [...new Set((enrollmentRows ?? []).map(row => row.class_id))]
    setHasEnrolledClasses(classIds.length > 0)
    if (!classIds.length) { setExams([]); setRequests([]); setAttemptedIds([]); setError(''); setLoading(false); return }
    const [{ data: examRows, error: examError }, { data: classRows }] = await Promise.all([
      supabase.from('quizzes').select('id,class_id,title,opens_at,closes_at,time_limit_minutes,archived_at').in('class_id', classIds).eq('activity_type', 'exam').not('published_at', 'is', null).order('closes_at', { ascending: false }),
      supabase.from('classes').select('id,name,section,subject_id').in('id', classIds),
    ])
    if (!isLatest()) return
    if (examError) { setError('Could not load published exams. Check your connection and refresh this page.'); setLoading(false); return }
    const rows = (examRows ?? []) as Exam[]
    if (rows.length) {
      const ids = rows.map(row => row.id)
      const subjectIds = [...new Set((classRows ?? []).map(item => item.subject_id).filter((id): id is string => Boolean(id)))]
      const subjectQuery = subjectIds.length ? supabase.from('subjects').select('id,name').in('id', subjectIds) : Promise.resolve({ data: [] })
      const [{ data: subjectRows }, { data: attemptRows, error: attemptError }, { data: requestRows, error: requestError }] = await Promise.all([
        subjectQuery,
        supabase.from('quiz_attempts').select('quiz_id').eq('student_id', userId).in('quiz_id', ids),
        supabase.from('missed_exam_requests').select('id,quiz_id,reason,status,created_at').eq('student_id', userId).in('quiz_id', ids),
      ])
      if (!isLatest()) return
      const classDetails = new Map((classRows ?? []).map(item => [item.id, item]))
      const subjectNames = new Map((subjectRows ?? []).map(item => [item.id, item.name]))
      setExams(rows.map(row => { const classRow = classDetails.get(row.class_id); return { ...row, class_name: classRow?.name, section: classRow?.section, subject_name: classRow?.subject_id ? subjectNames.get(classRow.subject_id) ?? null : null } }))
      if (!attemptError) setAttemptedIds([...new Set((attemptRows ?? []).map(row => row.quiz_id))])
      if (!requestError) setRequests((requestRows ?? []) as RequestRow[])
      const missingRecoverySetup = requestError?.code === 'PGRST202' || requestError?.code === 'PGRST205' || requestError?.code === '42883' || requestError?.code === '42P01'
      const pageError = examError
        ? 'Could not load published exams. Check your connection and refresh this page.'
        : attemptError
          ? 'Could not check your exam attempts. Refresh this page before requesting access.'
          : missingRecoverySetup
            ? 'Missed-exam requests are not set up yet. Apply Supabase SQL step 79, then reload this page.'
            : requestError
              ? 'Could not load your exam requests. Check your connection and try again.'
              : ''
      setError(pageError)
    } else { setExams([]); setAttemptedIds([]); setRequests([]); setError('') }
    } catch {
      if (isLatest()) setError('Could not load your missed exams. Check your connection and refresh this page.')
    } finally {
      if (isLatest()) { setLoading(false); setRefreshing(false) }
    }
  }, [userId])

  useEffect(() => {
    if (!supabase) { void load(); return }
    const client = supabase
    const refreshQuietly = () => { if (document.visibilityState === 'visible') void load(true) }
    void load()
    const fallbackRefresh = window.setInterval(refreshQuietly, 60_000)
    const channel = client.channel(`take-exams-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missed_exam_requests', filter: `student_id=eq.${userId}` }, refreshQuietly)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_attempts', filter: `student_id=eq.${userId}` }, refreshQuietly)
      .subscribe()
    window.addEventListener('focus', refreshQuietly)
    document.addEventListener('visibilitychange', refreshQuietly)
    return () => {
      loadSequence.current += 1
      window.clearInterval(fallbackRefresh)
      window.removeEventListener('focus', refreshQuietly)
      document.removeEventListener('visibilitychange', refreshQuietly)
      void client.removeChannel(channel)
    }
  }, [load, userId])

  const requestExam = async (event: FormEvent<HTMLFormElement>, exam: Exam) => {
    event.preventDefault()
    if (!supabase || busyKeyRef.current) return
    busyKeyRef.current = exam.id
    setBusyKey(exam.id); setError(''); setNotice('')
    try {
      const { error: requestError } = await supabase.rpc('request_missed_exam', { target_quiz: exam.id, request_reason: reasons[exam.id] ?? '' })
      if (requestError) setError(requestError.code === '42501'
        ? 'You must be enrolled in this class to request exam access. Contact your teacher if your class access changed.'
        : requestError.code === '22023'
          ? 'Explain your reason in at least five characters, then send the request again.'
          : requestError.code === '23514'
            ? 'This exam may already have a request or attempt, or its status changed. Refresh the page to check.'
            : 'Your request could not be sent. Your reason is still here; check your connection and try again.')
      else { setNotice(`Your request for ${exam.title} was sent to your teacher.`); setReasons(current => ({ ...current, [exam.id]: '' })); await load(true) }
    } catch {
      setError('Your request could not be sent. Your reason is still here; check your connection and try again.')
    } finally { busyKeyRef.current = ''; setBusyKey('') }
  }

  const redeemCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || busyKeyRef.current) return
    busyKeyRef.current = 'code'
    setBusyKey('code'); setError(''); setNotice('')
    try {
      const { data, error: redeemError } = await supabase.rpc('redeem_quiz_access_code', { target_code: code, expected_attempt: null })
      if (redeemError) {
        setError(redeemError.code === '22023'
          ? 'This code is not for starting a missed exam. Check the code with your teacher.'
          : redeemError.code === '23514'
            ? 'This approval is no longer available, another exam attempt is active, or the exam is not ready. Refresh the page or contact your teacher.'
            : 'This code could not be accepted. It may be expired, used, for another account, or your class access may have changed.')
        return
      }
      const access = data as { quiz_id?: string; class_id?: string; attempt_id?: string }
      if (!access?.quiz_id || !access.class_id || !access.attempt_id) { setError('The teacher code could not open an exam. Ask your teacher to issue a new code.'); return }
      navigate(`/classes/${access.class_id}?tab=classwork&focus=assessment-published&quiz=${encodeURIComponent(access.quiz_id)}&resumeAttempt=${encodeURIComponent(access.attempt_id)}`)
    } catch {
      setError('The code could not be checked. It is still here; check your connection and try again.')
    } finally { busyKeyRef.current = ''; setBusyKey('') }
  }

  const examRequest = (quizId: string) => requests.find(row => row.quiz_id === quizId)
  const missedExams = exams.filter(exam => new Date(exam.closes_at).getTime() <= clock && !attemptedIds.includes(exam.id))
  const filteredMissedExams = missedExams.filter(exam => `${exam.title} ${exam.subject_name ?? ''} ${exam.class_name ?? ''} ${exam.section ?? ''}`.toLowerCase().includes(examSearch.trim().toLowerCase()))

  return <div className="page-content take-exam-page">
    <div className="welcome-row page-title-row"><div><div className="eyebrow eyebrow-dark">STUDENT ASSESSMENTS</div><h1>Take Exam</h1><p>Request permission for an exam you missed, or enter the one-time code your teacher gave you.</p></div><div className="take-exam-header-actions"><Button type="button" variant="outline" onClick={() => void load(true)} disabled={refreshing || loading || Boolean(busyKey)}><RefreshCw size={15} className={refreshing ? 'teacher-report-refreshing' : ''} />{refreshing ? 'Refreshing' : 'Refresh'}</Button></div></div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    <section className="panel take-exam-code-panel"><div className="take-exam-section-heading"><span className="take-exam-icon"><KeyRound size={18} /></span><div><span className="section-kicker">TEACHER ACCESS CODE</span><h2>Enter your exam code</h2><p>Codes are for one student, one exam, one use, and expire after 30 minutes.</p></div></div><form className="take-exam-code-form" onSubmit={event => void redeemCode(event)}><label htmlFor="take-exam-code">10-character code</label><div><input id="take-exam-code" value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 10))} minLength={10} maxLength={10} autoCapitalize="characters" autoComplete="one-time-code" placeholder="Enter code" required /><Button disabled={Boolean(busyKey) || code.length !== 10}>{busyKey === 'code' ? <><LoaderCircle className="take-exam-spinner" size={15} /> Checking...</> : <>Continue to exam <ArrowRight size={15} /></>}</Button></div></form></section>
    <section className="take-exam-list-section"><div className="take-exam-section-heading"><span className="take-exam-icon"><BookOpenCheck size={18} /></span><div><span className="section-kicker">MISSED EXAMS</span><h2>Request access to a missed exam</h2><p>Your teacher reviews the request and issues a private code if they approve it.</p></div></div>
      {!loading && (missedExams.length > 3 || Boolean(examSearch)) && <div className="take-exam-search"><Search size={17} aria-hidden="true" /><input type="search" aria-label="Filter missed exams" value={examSearch} onChange={event => setExamSearch(event.target.value)} placeholder="Search by exam, subject, or class" /></div>}
      {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading your exams...</p></div> : missedExams.length === 0 ? <div className="take-exam-empty"><ClipboardCheck size={19} /><span>{hasEnrolledClasses ? "No missed exams need a request right now." : "Join a class first to see exams you can request access to."}</span>{!hasEnrolledClasses && <Link className="take-exam-empty-link" to="/classes">Browse my classes <ArrowRight size={14} /></Link>}</div> : <div className="take-exam-list">{filteredMissedExams.length ? filteredMissedExams.map(exam => { const request = examRequest(exam.id); return <article className="panel take-exam-card" key={exam.id}><div className="take-exam-card-heading"><div><span className="section-kicker">{request?.status === 'code_issued' ? 'APPROVED' : 'EXAM'}</span><h3>{exam.title}</h3><small className="take-exam-class-context">{exam.subject_name ? exam.subject_name + ' | ' : ''}{exam.class_name ?? 'Class'}{exam.section ? ' | ' + exam.section : ''}</small></div><span className={`take-exam-status is-${request?.status ?? 'missed'}`}>{request?.status === 'code_issued' ? 'Code issued' : request?.status ?? 'Missed'}</span></div><p><CalendarClock size={14} /> Closed {new Date(exam.closes_at).toLocaleString()} <span> | </span> {exam.time_limit_minutes} minutes</p>{request && request.status !== 'declined' ? <div className="take-exam-request-status">{request.status === 'pending' ? 'Your request is waiting for teacher review.' : request.status === 'code_issued' ? 'Your teacher approved this request. Enter the code above to begin.' : 'This request was completed.'}</div> : <form className="take-exam-request-form" onSubmit={event => void requestExam(event, exam)}><label htmlFor={`exam-reason-${exam.id}`}>Why were you unable to take it?</label><textarea id={`exam-reason-${exam.id}`} value={reasons[exam.id] ?? ''} onChange={event => setReasons(current => ({ ...current, [exam.id]: event.target.value }))} maxLength={1000} minLength={5} rows={3} placeholder="Briefly explain the emergency or reason you missed the exam." required /><Button disabled={Boolean(busyKey) || (reasons[exam.id] ?? '').trim().length < 5}>{busyKey === exam.id ? 'Sending...' : <>Request exam access <Send size={14} /></>}</Button></form>}</article> }) : <div className="take-exam-empty">No missed exams match this search.</div>}</div>}
    </section>
  </div>
}
