import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Clock3, Copy, GraduationCap, LogOut, Plus, RefreshCw, Search, Trash2, Users, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { supabase } from '../lib/supabase'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Dialog } from './ui/dialog'
import { Badge } from './ui/badge'
import { Label } from './ui/label'
import { Skeleton } from './ui/skeleton'

type Role = 'super_admin' | 'teacher' | 'student'
type ClassRow = { id: string; name: string; section: string | null; subject_id: string | null; room: string | null; enrollment_code: string; is_active: boolean; teacher_id: string }
type Option = { id: string; name: string }
type EnrollmentRequest = { class_id: string; class_name: string; enrollment_status: 'pending' | 'rejected' | 'teacher_removed' | 'left' | 'removed'; requested_at: string }
const classSchema = z.object({ name: z.string().trim().min(2).max(100), section: z.string(), room: z.string(), grade_level: z.string(), description: z.string(), subject_id: z.string().min(1, 'Choose a subject.'), enrollment_requires_approval: z.boolean() })
type ClassValues = z.infer<typeof classSchema>
const joinSchema = z.object({ code: z.string().trim().regex(/^QUOR-[A-Z0-9]{5,8}$/i, 'Enter a class code such as QUOR-8X29K.') })
type JoinValues = z.infer<typeof joinSchema>

export function ClassesPage({ profile }: { profile: { id: string; role: Role } }) {
  const [searchParams] = useSearchParams()
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [subjects, setSubjects] = useState<Option[]>([])
  const [requests, setRequests] = useState<EnrollmentRequest[]>([])
  const [studentTab, setStudentTab] = useState<'classes' | 'requests'>(() => searchParams.get('tab') === 'requests' ? 'requests' : 'classes')
  const [joinModalOpen, setJoinModalOpen] = useState(false)
  const [classSearch, setClassSearch] = useState('')
  const [requestsError, setRequestsError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmAction, setConfirmAction] = useState<{ kind: 'leave' | 'delete'; item: ClassRow } | { kind: 'cancel'; request: EnrollmentRequest } | null>(null)
  const loadSequence = useRef(0)
  const focusedRequestClass = useRef('')
  const createForm = useForm<ClassValues>({ resolver: zodResolver(classSchema), defaultValues: { name: '', section: '', room: '', grade_level: '', description: '', subject_id: '', enrollment_requires_approval: false } })
  const joinForm = useForm<JoinValues>({ resolver: zodResolver(joinSchema), defaultValues: { code: '' } })
  useEffect(() => {
    if (profile.role !== 'student') return
    const tab = searchParams.get('tab')
    if (tab === 'classes' || tab === 'requests') setStudentTab(tab)
  }, [profile.role, searchParams])
  const focusRequestClassId = searchParams.get('focus')
  useEffect(() => {
    if (!focusRequestClassId || studentTab !== 'requests' || loading || focusedRequestClass.current === focusRequestClassId) return
    focusedRequestClass.current = focusRequestClassId
    const target = document.getElementById(`student-enrollment-${focusRequestClassId}`)
    if (!target) return
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    target.focus({ preventScroll: true })
  }, [focusRequestClassId, loading, requests, studentTab])

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    if (!supabase) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    setError(''); setRequestsError('')
    try {
      const [classResult, subjectResult, requestResult] = await Promise.all([
        supabase.from('classes').select('id,name,section,subject_id,room,enrollment_code,is_active,teacher_id').order('created_at', { ascending: false }),
        supabase.from('subjects').select('id,name').order('name'),
        profile.role === 'student'
          ? supabase.rpc('get_my_class_enrollment_requests')
          : Promise.resolve(null),
      ])
      if (!isLatest()) return
      const failure = classResult.error || subjectResult.error
      if (failure) setError(failure.message)
      else {
        setClasses((classResult.data ?? []) as ClassRow[]); setSubjects((subjectResult.data ?? []) as Option[])
      }
      if (profile.role === 'student') {
        const requestData = requestResult?.data
        const requestError = requestResult?.error
        if (requestError) {
          const missingHistoryRpc = requestError.code === 'PGRST202' || requestError.code === '42883'
          setRequestsError(missingHistoryRpc
            ? 'Could not load previous requests. Apply Supabase SQL step 48 to enable request history.'
            : `Could not refresh previous requests. ${requestError.message}`)
        }
        else setRequests((requestData ?? []) as EnrollmentRequest[])
      } else setRequests([])
    } catch (cause) {
      if (isLatest()) setError(cause instanceof Error ? cause.message : 'Could not load your classes.')
    } finally {
      if (isLatest()) setLoading(false)
    }
  }, [profile.id, profile.role])
  useEffect(() => {
    void load()
    let refreshTimer: number | undefined
    const fallbackRefresh = profile.role === 'student'
      ? window.setInterval(() => {
        if (document.visibilityState === 'visible') void load()
      }, 60_000)
      : undefined
    const refreshWhenVisible = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => void load(), 250)
    }
    window.addEventListener('focus', refreshWhenVisible)
    window.addEventListener('pageshow', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    const client = supabase
    const channel = client && profile.role === 'student'
      ? client.channel(`class-enrollments-${profile.id}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'class_enrollments', filter: `student_id=eq.${profile.id}` }, () => void load())
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'class_enrollments', filter: `student_id=eq.${profile.id}` }, () => void load())
        .subscribe()
      : null
    return () => {
      loadSequence.current += 1
      window.clearTimeout(refreshTimer)
      if (fallbackRefresh !== undefined) window.clearInterval(fallbackRefresh)
      window.removeEventListener('focus', refreshWhenVisible)
      window.removeEventListener('pageshow', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      if (channel && client) void client.removeChannel(channel)
    }
  }, [load, profile.id, profile.role])
  useEffect(() => {
    if (!joinModalOpen) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) setJoinModalOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [joinModalOpen, busy])
  const createClass = createForm.handleSubmit(async values => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: createError } = await supabase.from('classes').insert({
        teacher_id: profile.id, name: values.name, section: values.section || null, room: values.room || null,
        grade_level: values.grade_level || null, description: values.description || null,
        subject_id: values.subject_id || null, enrollment_requires_approval: values.enrollment_requires_approval,
      })
      if (createError) setError(createError.message)
      else { createForm.reset(); setNotice('Class created. Share its enrollment code with students.'); await load() }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create this class.')
    } finally { setBusy(false) }
  })
  const joinClass = joinForm.handleSubmit(async ({ code }) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: joinError } = await supabase.rpc('join_class_with_code', { class_code: code.trim().toUpperCase() })
      if (joinError) setError(joinError.message)
      else {
        const state = data?.[0]?.enrollment_status
        setNotice(state === 'pending' ? 'Request sent. Your teacher must approve your enrollment.' : state === 'enrolled' ? 'You are enrolled in the class.' : `Your enrollment is currently ${state ?? 'updated'}.`)
        joinForm.reset(); setJoinModalOpen(false); setStudentTab(state === 'pending' ? 'requests' : 'classes'); await load()
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not join this class. Check the code and try again.')
    } finally { setBusy(false) }
  })
  const cancelEnrollmentRequest = async (request: EnrollmentRequest) => {
    if (!supabase || request.enrollment_status !== 'pending') return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: cancelError } = await supabase.rpc('leave_class_enrollment', { target_class: request.class_id })
      setConfirmAction(null)
      if (cancelError) setError(cancelError.message)
      else { setNotice(`Your request to join ${request.class_name} was canceled.`); await load() }
    } catch (cause) {
      setConfirmAction(null)
      setError(cause instanceof Error ? cause.message : 'Could not cancel this enrollment request.')
    } finally { setBusy(false) }
  }
  const regenerate = async (item: ClassRow) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: regenError } = await supabase.rpc('regenerate_class_enrollment_code', { target_class: item.id })
      if (regenError) setError(regenError.message)
      else { setClasses(prev => prev.map(row => row.id === item.id ? { ...row, enrollment_code: data as string } : row)); setNotice('Enrollment code regenerated.') }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not regenerate this enrollment code.')
    } finally { setBusy(false) }
  }
  const copyCode = async (code: string) => {
    try { await navigator.clipboard.writeText(code); setNotice('Enrollment code copied.') }
    catch { setError('Could not access clipboard. Select and copy the code manually.') }
  }
  const leaveClass = async (item: ClassRow) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: leaveError } = await supabase.rpc('leave_class_enrollment', { target_class: item.id })
      setConfirmAction(null)
      if (leaveError) setError(leaveError.message)
      else { setNotice(`You left ${item.name}.`); await load() }
    } catch (cause) {
      setConfirmAction(null)
      setError(cause instanceof Error ? cause.message : 'Could not leave this class.')
    } finally { setBusy(false) }
  }
  const deleteClass = async (item: ClassRow) => {
    if (!supabase || !isTeacher) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: deleteError } = await supabase.from('classes').delete().eq('id', item.id).eq('teacher_id', profile.id)
      setConfirmAction(null)
      if (deleteError) setError(deleteError.message)
      else { setNotice(`Class ${item.name} was deleted.`); await load() }
    } catch (cause) {
      setConfirmAction(null)
      setError(cause instanceof Error ? cause.message : 'Could not delete this class.')
    } finally { setBusy(false) }
  }
  const subjectName = (id: string | null) => subjects.find(s => s.id === id)?.name ?? 'Class workspace'
  const searchedClasses = classes.filter(item => [item.name, subjectName(item.subject_id), item.section ?? '', item.room ?? ''].join(' ').toLowerCase().includes(classSearch.trim().toLowerCase()))
  const isTeacher = profile.role === 'teacher'
  const isStudent = profile.role === 'student'
  return <div className="page-content"><div className="welcome-row page-title-row"><div><div className="eyebrow eyebrow-dark">{isStudent ? 'STUDENT SPACE' : 'MY TEACHING SPACE'}</div><h1>My classes</h1><p>{isStudent ? 'Your classes and learning activities in one place.' : 'Create classes for your students and manage their learning activities.'}</p></div>{isStudent ? <div className="student-class-heading-actions"><Button type="button" onClick={() => { setError(''); joinForm.reset(); joinForm.clearErrors(); setJoinModalOpen(true) }}><Plus size={15} /> Join a class</Button><Button type="button" variant="outline" onClick={() => void load()} disabled={busy}><RefreshCw size={15} /> Refresh</Button></div> : <Button variant="outline" onClick={() => void load()} disabled={busy}><RefreshCw size={15} /> Refresh</Button>}</div>{error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}{isStudent && <nav className="student-class-nav" aria-label="My classes sections"><button type="button" className={studentTab === 'classes' ? 'active' : ''} aria-current={studentTab === 'classes' ? 'page' : undefined} onClick={() => setStudentTab('classes')}><BookOpen size={16} /> My classes <span>{classes.length}</span></button><button type="button" className={studentTab === 'requests' ? 'active' : ''} aria-current={studentTab === 'requests' ? 'page' : undefined} onClick={() => setStudentTab('requests')}><Clock3 size={16} /> Requests <span>{requests.length}</span></button></nav>}
    {isStudent && requestsError && <div className="inline-error" role="status">{requestsError}</div>}{isStudent && studentTab === 'requests' && !loading && requests.length === 0 && !requestsError && <div className="student-requests-empty"><span><GraduationCap size={21} /></span><div><strong>No enrollment requests yet</strong><p>When you join a class that needs approval, you can track it here.</p></div></div>}
    {isStudent && studentTab === 'requests' && requests.length > 0 && <section className="student-enrollment-requests"><header><div><span className="section-kicker">ENROLLMENT</span><h2>Enrollment status</h2></div><span>{requests.length}</span></header><div className="student-enrollment-request-list">{requests.map(request => <article id={`student-enrollment-${request.class_id}`} tabIndex={-1} className={focusRequestClassId === request.class_id ? 'student-enrollment-request-focus' : undefined} key={request.class_id}><div><strong>{request.class_name}</strong><small>Request started {new Date(request.requested_at).toLocaleDateString()}</small></div><Badge variant={request.enrollment_status === 'pending' ? 'warning' : request.enrollment_status === 'rejected' ? 'destructive' : request.enrollment_status === 'teacher_removed' ? 'outline' : 'secondary'} className={`student-enrollment-status ${request.enrollment_status}`}>{request.enrollment_status === 'pending' ? 'Awaiting teacher' : request.enrollment_status === 'rejected' ? 'Declined' : request.enrollment_status === 'teacher_removed' ? 'Removed by teacher' : request.enrollment_status === 'left' ? 'You left this class' : 'Enrollment ended'}</Badge><p>{request.enrollment_status === 'pending' ? 'Your teacher will review this request. This class will appear in My Classes after approval.' : request.enrollment_status === 'teacher_removed' ? 'Your teacher removed your class access. Contact them if you need to rejoin, then enter the class code below.' : request.enrollment_status === 'left' ? 'You left this class. Enter the class code below if you want to request access again.' : request.enrollment_status === 'removed' ? 'This class enrollment ended. Ask your teacher for the class code if you want to join again.' : 'If you still want to join, enter the class code again below to send a new request.'}</p>{request.enrollment_status === 'pending' && <Button type="button" variant="outline" size="sm" className="student-cancel-request" disabled={busy} onClick={() => setConfirmAction({ kind: 'cancel', request })}><X size={14} /> Cancel request</Button>}</article>)}</div></section>}
    {isTeacher && <section className="panel class-create-panel"><div className="admin-heading"><div className="panel-mark"><Plus size={18} /></div><div><span className="section-kicker">TEACHER TOOLS</span><h2>Create a class</h2></div></div><form className="class-form" onSubmit={createClass}><label>Class name<Input placeholder="Biology 10" {...createForm.register('name')} />{createForm.formState.errors.name && <span className="field-error">{createForm.formState.errors.name.message}</span>}</label><label>Section<Input placeholder="Section A" {...createForm.register('section')} /></label><label>Room<Input placeholder="Room 204" {...createForm.register('room')} /></label><label>Subject<select {...createForm.register('subject_id')}><option value="">Choose a subject</option>{subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{subjects.length === 0 && <small><Link to="/subjects">Add a subject first</Link></small>}</label><label>Grade level<Input placeholder="Grade 10" {...createForm.register('grade_level')} /></label><label className="approval-field"><input type="checkbox" {...createForm.register('enrollment_requires_approval')} /> Require approval for enrollment</label><Button disabled={busy || subjects.length === 0}><Plus size={15} /> Create class</Button></form></section>}
    {isStudent && studentTab === 'requests' ? null : <>{isStudent && classes.length > 0 && <div className="student-class-toolbar"><label><Search size={17} /><input type="search" value={classSearch} onChange={event => setClassSearch(event.target.value)} placeholder="Search your classes" aria-label="Search your classes" /></label><span>{searchedClasses.length} classes</span></div>}{loading ? isStudent ? <div className="student-class-skeleton-grid" role="status" aria-label="Loading your classes"><span className="sr-only">Loading your classes</span>{[0, 1, 2].map(item => <div className="student-class-skeleton-card" key={item}><Skeleton className="student-skeleton-icon" /><Skeleton className="student-skeleton-title" /><Skeleton className="student-skeleton-line" /><Skeleton className="student-skeleton-footer" /></div>)}</div> : <div className="empty-state"><div className="loading-mark" /><p>Loading your classes…</p></div> : classes.length === 0 ? <div className="empty-state"><div className="empty-icon"><BookOpen size={22} /></div><h2>No classes yet</h2><p>{isStudent ? 'Join a class with the enrollment code from your teacher.' : 'Create a subject above, then build your first class and share its enrollment code with students.'}</p></div> : <div className="class-grid">{searchedClasses.length === 0 ? <div className="student-classes-empty"><Search size={19} /><strong>No matching classes</strong><p>Try another class name, subject, section, or room.</p></div> : searchedClasses.map(item => <article className={`class-card${isStudent ? ' student-class-card' : ''}`} key={item.id}><div className="class-card-banner"><div className="class-subject-mark"><BookOpen size={18} /></div><Badge variant={item.is_active ? 'success' : 'secondary'} className="class-status-badge">{item.is_active ? 'Active' : 'Inactive'}</Badge></div><div className="class-card-body"><h2>{item.name}</h2><p>{[subjectName(item.subject_id), item.section && `Section ${item.section}`, item.room && `Room ${item.room}`].filter(Boolean).join(' · ')}</p><div className="class-card-meta"><span><Users size={15} /> Class</span>{isStudent ? <Badge variant="success" className="student-enrolled-pill">Enrolled</Badge> : <span className="class-code">{item.enrollment_code}</span>}</div><Link className="class-open-link" to={`/classes/${item.id}`}>Open class <BookOpen size={14} /></Link>{(isTeacher || profile.role === 'super_admin') && <div className="class-actions"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void copyCode(item.enrollment_code)}><Copy size={13} /> Copy code</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void regenerate(item)}><RefreshCw size={13} /> Regenerate</Button></div>}{isTeacher && <div className="class-actions class-destructive-actions"><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmAction({ kind: 'delete', item })}><Trash2 size={13} /> Delete class</Button></div>}{isStudent && <div className="class-actions"><Button type="button" variant="ghost" size="sm" className="student-leave-class-button" disabled={busy} onClick={() => setConfirmAction({ kind: 'leave', item })}><LogOut size={14} /> Leave class</Button></div>}</div></article>)}</div>}</>}
    <Dialog open={joinModalOpen && isStudent} onOpenChange={setJoinModalOpen} className="student-join-modal" closeOnBackdrop={!busy} ariaLabelledBy="student-join-title">
      <button type="button" className="student-join-close" aria-label="Close join class dialog" disabled={busy} onClick={() => setJoinModalOpen(false)}><X size={19} /></button>
      <span className="student-join-icon"><Users size={20} /></span><span className="section-kicker">CLASS ENROLLMENT</span><h2 id="student-join-title">Join a class</h2><p>Enter the enrollment code your teacher shared with you.</p>
      {error && <div className="inline-error" role="alert">{error}</div>}
      <form className="join-form student-join-modal-form" onSubmit={joinClass}><Label>Class enrollment code<Input placeholder="QUOR-8X29K" autoCapitalize="characters" autoComplete="off" {...joinForm.register('code')} />{joinForm.formState.errors.code && <span className="field-error">{joinForm.formState.errors.code.message}</span>}</Label><Button disabled={busy}>{busy ? 'Joining…' : 'Join class'} <ArrowRight size={15} /></Button></form>
    </Dialog>{confirmAction && <div className="class-confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setConfirmAction(null) }}><section className="class-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="class-confirm-title"><span className="section-kicker">PLEASE CONFIRM</span><h2 id="class-confirm-title">{confirmAction.kind === 'delete' ? 'Delete this class?' : confirmAction.kind === 'cancel' ? 'Cancel join request?' : 'Leave this class?'}</h2><p>{confirmAction.kind === 'delete' ? <>Permanently delete <strong>{confirmAction.item.name}</strong>? Its classwork, submissions, quizzes, attendance, and grade records will also be deleted. This cannot be undone.</> : confirmAction.kind === 'cancel' ? <>Cancel your request to join <strong>{confirmAction.request.class_name}</strong>? You can request to join again with the class code.</> : <>Leave <strong>{confirmAction.item.name}</strong>? You will lose access until you join again using the class code.</>}</p><div className="class-confirm-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmAction(null)}>Cancel</Button><Button type="button" className="class-confirm-destructive" disabled={busy} onClick={() => confirmAction.kind === 'delete' ? void deleteClass(confirmAction.item) : confirmAction.kind === 'cancel' ? void cancelEnrollmentRequest(confirmAction.request) : void leaveClass(confirmAction.item)}>{busy ? 'Working…' : confirmAction.kind === 'delete' ? 'Delete class' : confirmAction.kind === 'cancel' ? 'Cancel request' : 'Leave class'}</Button></div></section></div>}</div>
}



