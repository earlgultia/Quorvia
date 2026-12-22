import { useCallback, useEffect, useRef, useState } from 'react'
import { Archive, ArrowRight, BookOpen, Clock3, Copy, Edit3, GraduationCap, Info, LogOut, Plus, RefreshCw, Search, Share2, Trash2, Users, X } from 'lucide-react'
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
type ClassRow = { id: string; name: string; section: string | null; subject_id: string | null; room: string | null; enrollment_code: string; is_active: boolean; enrollment_requires_approval: boolean; teacher_id: string }
type Option = { id: string; name: string }
type EnrollmentRequest = { class_id: string; class_name: string; enrollment_status: 'pending' | 'rejected' | 'teacher_removed' | 'left' | 'removed'; requested_at: string }
const classSchema = z.object({ name: z.string().trim().min(2).max(100), section: z.string(), room: z.string(), grade_level: z.string(), description: z.string(), subject_id: z.string().min(1, 'Choose a subject.'), enrollment_requires_approval: z.boolean() })
type ClassValues = z.infer<typeof classSchema>
const classEditSchema = z.object({ name: z.string().trim().min(2, 'Class name must be at least 2 characters.').max(100), section: z.string().max(100), room: z.string().max(100), subject_id: z.string(), enrollment_requires_approval: z.boolean() })
type ClassEditValues = z.infer<typeof classEditSchema>
const joinSchema = z.object({ code: z.string().trim().regex(/^QUOR-[A-Z0-9]{5,8}$/i, 'Enter a class code such as QUOR-8X29K.') })
type JoinValues = z.infer<typeof joinSchema>

export function ClassesPage({ profile }: { profile: { id: string; role: Role } }) {
  const [searchParams] = useSearchParams()
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [subjects, setSubjects] = useState<Option[]>([])
  const [requests, setRequests] = useState<EnrollmentRequest[]>([])
  const [studentTab, setStudentTab] = useState<'classes' | 'requests'>(() => searchParams.get('tab') === 'requests' ? 'requests' : 'classes')
  const [joinModalOpen, setJoinModalOpen] = useState(false)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [editingClass, setEditingClass] = useState<ClassRow | null>(null)
  const [detailsClass, setDetailsClass] = useState<ClassRow | null>(null)
  const [classEditError, setClassEditError] = useState('')
  const [classSearch, setClassSearch] = useState('')
  const [classStatusFilter, setClassStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [requestsError, setRequestsError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmAction, setConfirmAction] = useState<{ kind: 'leave' | 'delete' | 'archive' | 'reopen' | 'regenerate'; item: ClassRow } | { kind: 'cancel'; request: EnrollmentRequest } | null>(null)
  const loadSequence = useRef(0)
  const focusedRequestClass = useRef('')
  const createForm = useForm<ClassValues>({ resolver: zodResolver(classSchema), defaultValues: { name: '', section: '', room: '', grade_level: '', description: '', subject_id: '', enrollment_requires_approval: false } })
  const editForm = useForm<ClassEditValues>({ resolver: zodResolver(classEditSchema), defaultValues: { name: '', section: '', room: '', subject_id: '', enrollment_requires_approval: false } })
  const joinForm = useForm<JoinValues>({ resolver: zodResolver(joinSchema), defaultValues: { code: '' } })
  useEffect(() => {
    if (profile.role !== 'student') return
    const tab = searchParams.get('tab')
    if (tab === 'classes' || tab === 'requests') setStudentTab(tab)
  }, [profile.role, searchParams])
  useEffect(() => {
    if (!confirmAction || busy) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmAction(null)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [confirmAction, busy])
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
    setRefreshing(true)
    if (!supabase) { setLoading(false); setRefreshing(false); setLoadFailed(true); setError('Quorvia is not connected to the school workspace.'); return }
    setRequestsError('')
    try {
      const [classResult, subjectResult, requestResult, codeResult] = await Promise.all([
        supabase.from('classes').select('id,name,section,subject_id,room,is_active,enrollment_requires_approval,teacher_id').order('created_at', { ascending: false }),
        supabase.from('subjects').select('id,name').order('name'),
        profile.role === 'student'
          ? supabase.rpc('get_my_class_enrollment_requests')
          : Promise.resolve(null),
        profile.role === 'student'
          ? Promise.resolve({ data: [], error: null })
          : supabase.rpc('get_my_class_enrollment_codes', { target_class_ids: null }),
      ])
      if (!isLatest()) return
      const failure = classResult.error || subjectResult.error
      if (codeResult.error) { setLoadFailed(true); setError('Apply Supabase SQL step 91 to load class invitation codes securely.') }
      else if (failure) { setLoadFailed(true); setError(failure.code === '42501'
        ? 'Your account cannot load these classes. Sign in again or contact the class owner.'
        : 'Could not load classes and subjects. Check your connection, then try again.') }
      else {
        setLoadFailed(false)
        setError('')
        const enrollmentCodes = new Map(((codeResult.data ?? []) as { class_id: string; enrollment_code: string }[]).map(row => [row.class_id, row.enrollment_code]))
        setClasses((classResult.data ?? []).map(row => ({ ...row, enrollment_code: enrollmentCodes.get(row.id) ?? '' })) as ClassRow[]); setSubjects((subjectResult.data ?? []) as Option[])
      }
      if (profile.role === 'student') {
        const requestData = requestResult?.data
        const requestError = requestResult?.error
        if (requestError) {
          const missingHistoryRpc = requestError.code === 'PGRST202' || requestError.code === '42883'
          setRequestsError(missingHistoryRpc
            ? 'Request history is not set up yet. Apply Supabase SQL steps 48 and 74, then reload this page.'
            : 'Could not refresh previous requests. Check your connection and try again.')
        }
        else setRequests((requestData ?? []) as EnrollmentRequest[])
      } else setRequests([])
    } catch {
      if (isLatest()) { setLoadFailed(true); setError('Could not load your classes. Check your connection, then try again.') }
    } finally {
      if (isLatest()) { setLoading(false); setRefreshing(false) }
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
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'classes' }, () => void load())
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'subjects' }, () => void load())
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
      if (createError) {
        if (createError.code === '23514' || createError.code === '23503') setError('Choose a subject from your own subject list, then try again.')
        else if (createError.code === '42501') setError('Your teacher access changed. Refresh the page and try again.')
        else if (createError.code === '23505') setError('A class code conflict prevented creation. Please try again.')
        else setError('The class could not be created. Check your connection and try again.')
      }
      else { createForm.reset(); setCreateModalOpen(false); setNotice('Class created. Share its enrollment code with students.'); await load() }
    } catch {
      setError('The class could not be created. Check your connection and try again.')
    } finally { setBusy(false) }
  })
  const beginEditClass = (item: ClassRow) => {
    editForm.reset({ name: item.name, section: item.section ?? '', room: item.room ?? '', subject_id: item.subject_id ?? '', enrollment_requires_approval: item.enrollment_requires_approval })
    setClassEditError('')
    setEditingClass(item)
  }
  const saveClassEdit = editForm.handleSubmit(async values => {
    if (!supabase || profile.role !== 'teacher' || !editingClass) return
    const updatedName = values.name.trim()
    const updatedSection = values.section.trim() || null
    const updatedRoom = values.room.trim() || null
    const updatedSubjectId = values.subject_id || null
    if (updatedName === editingClass.name && updatedSection === editingClass.section && updatedRoom === editingClass.room && updatedSubjectId === editingClass.subject_id && values.enrollment_requires_approval === editingClass.enrollment_requires_approval) {
      setNotice('No class details were changed.')
      setEditingClass(null)
      return
    }
    setBusy(true); setClassEditError('')
    try {
      const { data, error: updateError } = await supabase.from('classes')
        .update({ name: updatedName, section: updatedSection, room: updatedRoom, subject_id: updatedSubjectId, enrollment_requires_approval: values.enrollment_requires_approval })
        .eq('id', editingClass.id).eq('teacher_id', profile.id).select('id').maybeSingle()
      if (updateError) {
        setClassEditError(updateError.code === '42501'
          ? 'You no longer have permission to edit this class.'
          : updateError.code === '23514'
            ? 'Choose one of your own subjects for this class.'
            : 'The class details could not be saved. Check your connection and try again.')
        return
      }
      if (!data) {
        setClassEditError('This class is no longer available to edit. Refresh your class list and try again.')
        return
      }
      setClasses(previous => previous.map(item => item.id === editingClass.id
        ? { ...item, name: updatedName, section: updatedSection, room: updatedRoom, subject_id: updatedSubjectId, enrollment_requires_approval: values.enrollment_requires_approval }
        : item))
      setNotice(`${updatedName} was updated.`)
      setEditingClass(null)
    } catch {
      setClassEditError('The class details could not be saved. Check your connection and try again.')
    } finally { setBusy(false) }
  })
  const joinClass = joinForm.handleSubmit(async ({ code }) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: joinError } = await supabase.rpc('join_class_with_code', { class_code: code.trim().toUpperCase() })
      if (joinError) {
        setError(joinError.code === '22023'
          ? 'That code was not found or the class is no longer accepting students. Check the code with your teacher.'
          : joinError.code === '42501'
            ? 'Only an active student account can join a class. Contact the Super Admin if you think this is a mistake.'
            : joinError.code === '28000'
              ? 'Your sign-in session expired. Log in again, then retry the class code.'
              : 'We could not submit your join request. Check your connection and try again.')
        return
      }
      const state = data?.[0]?.enrollment_status
      if (state === 'invalid_code') {
        setError('That code was not found or the class is no longer accepting students. Check the code with your teacher.')
        return
      }
      if (state === 'rate_limited') {
        setError('Too many incorrect class codes were entered. Wait 15 minutes, then try again or ask your teacher to share the code.')
        return
      }
      if (typeof state !== 'string' || !['pending', 'enrolled', 'rejected', 'removed', 'left', 'teacher_removed'].includes(state)) {
        setError('Quorvia did not receive a valid enrollment result. Your class code is still here; please retry or contact your teacher.')
        return
      }
      setNotice(state === 'pending'
        ? 'Request sent. Your teacher must approve your enrollment.'
        : state === 'enrolled'
          ? 'You are enrolled in the class.'
          : state === 'rejected'
            ? 'Your earlier request was declined. You can request access again with this code.'
            : `Your enrollment is currently ${state.replace('_', ' ')}. Ask your teacher if you need access restored.`)
      joinForm.reset(); setJoinModalOpen(false); setStudentTab(state === 'pending' || state === 'rejected' || state === 'removed' || state === 'left' || state === 'teacher_removed' ? 'requests' : 'classes'); await load()
    } catch {
      setError('We could not submit your join request. Your code is still here; check your connection and try again.')
    } finally { setBusy(false) }
  })
  const cancelEnrollmentRequest = async (request: EnrollmentRequest) => {
    if (!supabase || request.enrollment_status !== 'pending') return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: cancelError } = await supabase.rpc('leave_class_enrollment', { target_class: request.class_id })
      setConfirmAction(null)
      if (cancelError) setError(cancelError.code === '22023'
        ? 'This request is no longer pending. Refresh your enrollment status and try again.'
        : cancelError.code === '42501'
          ? 'Your student access changed. Log in again and retry this action.'
          : 'We could not cancel this request. Check your connection and try again.')
      else { setNotice(`Your request to join ${request.class_name} was canceled.`); await load() }
    } catch {
      setConfirmAction(null)
      setError('We could not cancel this request. Check your connection and try again.')
    } finally { setBusy(false) }
  }
  const regenerate = async (item: ClassRow) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: regenError } = await supabase.rpc('regenerate_class_enrollment_code', { target_class: item.id })
      setConfirmAction(null)
      if (regenError) setError(regenError.code === '42501'
        ? 'Only the assigned teacher can change this class code.'
        : 'The class code could not be changed. Refresh the class list and try again.')
      else { setClasses(prev => prev.map(row => row.id === item.id ? { ...row, enrollment_code: data as string } : row)); setNotice('Enrollment code regenerated.') }
    } catch {
      setConfirmAction(null)
      setError('The class code could not be changed. Check your connection and try again.')
    } finally { setBusy(false) }
  }
  const copyCode = async (code: string) => {
    try { await navigator.clipboard.writeText(code); setNotice('Enrollment code copied.') }
    catch { setError('Could not access clipboard. Select and copy the code manually.') }
  }
  const shareClassInvite = async (item: ClassRow) => {
    const joinUrl = `${window.location.origin}/classes`
    const approvalNote = item.enrollment_requires_approval ? ' Your request will appear for me to approve.' : ''
    const message = `Join my Quorvia class, ${item.name}, with code ${item.enrollment_code}.${approvalNote} Open ${joinUrl}`
    if (navigator.share) {
      try {
        await navigator.share({ title: `Join ${item.name} on Quorvia`, text: message })
        setNotice('Class invitation shared.')
        return
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError') return
      }
    }
    try { await navigator.clipboard.writeText(message); setNotice('Class invitation copied. Send it to your students.') }
    catch { setError('Could not share or copy the invitation. You can still share the class code shown on the card.') }
  }
  const leaveClass = async (item: ClassRow) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: leaveError } = await supabase.rpc('leave_class_enrollment', { target_class: item.id })
      setConfirmAction(null)
      if (leaveError) setError(leaveError.code === '42501'
        ? 'Your student access changed. Log in again and retry this action.'
        : leaveError.code === '22023'
          ? 'You are no longer enrolled in this class. Refresh your class list.'
          : 'You could not leave this class. Check your connection and try again.')
      else { setNotice(`You left ${item.name}.`); await load() }
    } catch {
      setConfirmAction(null)
      setError('You could not leave this class. Check your connection and try again.')
    } finally { setBusy(false) }
  }
  const deleteClass = async (item: ClassRow) => {
    if (!supabase || !isTeacher) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: deleteError } = await supabase.from('classes').delete().eq('id', item.id).eq('teacher_id', profile.id)
      setConfirmAction(null)
      if (deleteError) setError(deleteError.code === '42501'
        ? 'Only the teacher who owns this class can delete it.'
        : 'The class could not be deleted. Refresh the class list and try again.')
      else { setNotice(`Class ${item.name} was deleted.`); await load() }
    } catch {
      setConfirmAction(null)
      setError('The class could not be deleted. Check your connection and try again.')
    } finally { setBusy(false) }
  }
  const setClassActive = async (item: ClassRow, active: boolean) => {
    if (!supabase || profile.role !== 'teacher') return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: actionError } = await supabase.rpc('set_class_active', { target_class: item.id, make_active: active })
      setConfirmAction(null)
      if (actionError) setError(actionError.code === '42501'
        ? 'Only the assigned teacher can change this class status.'
        : 'The class status could not be updated. Check your connection and try again.')
      else {
        setClasses(previous => previous.map(row => row.id === item.id ? { ...row, is_active: active } : row))
        setNotice(active ? `${item.name} is open to students again.` : `${item.name} was archived. Class records were kept.`)
      }
    } catch {
      setConfirmAction(null)
      setError('The class status could not be updated. Check your connection and try again.')
    } finally { setBusy(false) }
  }
  const subjectName = (id: string | null) => subjects.find(s => s.id === id)?.name ?? 'Class workspace'
  const searchedClasses = classes.filter(item => (classStatusFilter === 'all' || (classStatusFilter === 'active' ? item.is_active : !item.is_active)) && [item.name, subjectName(item.subject_id), item.section ?? '', item.room ?? ''].join(' ').toLowerCase().includes(classSearch.trim().toLowerCase()))
  const hasClassFilters = classStatusFilter !== 'all' || Boolean(classSearch.trim())
  const isTeacher = profile.role === 'teacher'
  const isStudent = profile.role === 'student'
  return <div className={`page-content classes-page ${isStudent ? 'student-classes-page' : 'teacher-classes-page'}`}><div className="welcome-row page-title-row"><div><div className="eyebrow eyebrow-dark">{isStudent ? 'STUDENT SPACE' : 'MY TEACHING SPACE'}</div><h1>My classes</h1><p>{isStudent ? 'Your classes and learning activities in one place.' : 'Create classes for your students and manage their learning activities.'}</p></div>{isStudent ? <div className="student-class-heading-actions"><Button type="button" onClick={() => { setError(''); joinForm.reset(); joinForm.clearErrors(); setJoinModalOpen(true) }}><Plus size={15} /> Join a class</Button><Button type="button" variant="outline" onClick={() => void load()} disabled={busy || refreshing}><RefreshCw size={15} /> Refresh</Button></div> : isTeacher ? <div className="teacher-class-heading-actions"><Button type="button" onClick={() => { setError(''); createForm.clearErrors(); setCreateModalOpen(true) }}><Plus size={15} /> Create class</Button><Button type="button" variant="outline" onClick={() => void load()} disabled={busy || refreshing}><RefreshCw size={15} /> Refresh</Button></div> : <Button variant="outline" onClick={() => void load()} disabled={busy || refreshing}><RefreshCw size={15} /> Refresh</Button>}</div>{error && !joinModalOpen && !createModalOpen && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}{isStudent && <nav className="student-class-nav" aria-label="My classes sections"><button type="button" className={studentTab === 'classes' ? 'active' : ''} aria-current={studentTab === 'classes' ? 'page' : undefined} onClick={() => setStudentTab('classes')}><BookOpen size={16} /> My classes <span>{classes.length}</span></button><button type="button" className={studentTab === 'requests' ? 'active' : ''} aria-current={studentTab === 'requests' ? 'page' : undefined} onClick={() => setStudentTab('requests')}><Clock3 size={16} /> Requests <span>{requests.length}</span></button></nav>}
    {isStudent && requestsError && <div className="inline-error" role="status">{requestsError}</div>}{isStudent && studentTab === 'requests' && !loading && requests.length === 0 && !requestsError && <div className="student-requests-empty"><span><GraduationCap size={21} /></span><div><strong>No enrollment requests yet</strong><p>When you join a class that needs approval, you can track it here.</p></div></div>}
    {isStudent && studentTab === 'requests' && requests.length > 0 && <section className="student-enrollment-requests"><header><div><span className="section-kicker">ENROLLMENT</span><h2>Enrollment status</h2></div><span>{requests.length}</span></header><div className="student-enrollment-request-list">{requests.map(request => <article id={`student-enrollment-${request.class_id}`} tabIndex={-1} className={focusRequestClassId === request.class_id ? 'student-enrollment-request-focus' : undefined} key={request.class_id}><div><strong>{request.class_name}</strong><small>Request started {new Date(request.requested_at).toLocaleDateString()}</small></div><Badge variant={request.enrollment_status === 'pending' ? 'warning' : request.enrollment_status === 'rejected' ? 'destructive' : request.enrollment_status === 'teacher_removed' ? 'outline' : 'secondary'} className={`student-enrollment-status ${request.enrollment_status}`}>{request.enrollment_status === 'pending' ? 'Awaiting teacher' : request.enrollment_status === 'rejected' ? 'Declined' : request.enrollment_status === 'teacher_removed' ? 'Removed by teacher' : request.enrollment_status === 'left' ? 'You left this class' : 'Enrollment ended'}</Badge><p>{request.enrollment_status === 'pending' ? 'Your teacher will review this request. This class will appear in My Classes after approval.' : request.enrollment_status === 'teacher_removed' ? 'Your teacher removed your class access. Contact them if you need to rejoin, then enter the class code below.' : request.enrollment_status === 'left' ? 'You left this class. Enter the class code below if you want to request access again.' : request.enrollment_status === 'removed' ? 'This class enrollment ended. Ask your teacher for the class code if you want to join again.' : 'If you still want to join, enter the class code again below to send a new request.'}</p>{request.enrollment_status === 'pending' && <Button type="button" variant="outline" size="sm" className="student-cancel-request" disabled={busy} onClick={() => setConfirmAction({ kind: 'cancel', request })}><X size={14} /> Cancel request</Button>}</article>)}</div></section>}
    {isTeacher && <Dialog open={createModalOpen} onOpenChange={open => { if (!busy) setCreateModalOpen(open) }} className="student-join-modal class-create-modal" closeOnBackdrop={!busy} ariaLabelledBy="teacher-create-class-title"><button type="button" className="student-join-close" aria-label="Close create class dialog" disabled={busy} onClick={() => setCreateModalOpen(false)}><X size={19} /></button><span className="student-join-icon"><Plus size={20} /></span><span className="section-kicker">TEACHER TOOLS</span><h2 id="teacher-create-class-title">Create a class</h2><p>Set up a class for your students. You can share its enrollment code after creating it.</p>{error && <div className="inline-error" role="alert">{error}</div>}{subjects.length === 0 && <div className="class-create-subject-note">Add a subject before creating a class. <Link to="/subjects" onClick={() => setCreateModalOpen(false)}>Open Subjects <ArrowRight size={13} /></Link></div>}<form className="class-form" onSubmit={createClass}><label>Class name<Input placeholder="Biology 10" {...createForm.register('name')} />{createForm.formState.errors.name && <span className="field-error">{createForm.formState.errors.name.message}</span>}</label><label>Section<Input placeholder="Section A" {...createForm.register('section')} /></label><label>Room<Input placeholder="Room 204" {...createForm.register('room')} /></label><label>Subject<select {...createForm.register('subject_id')}><option value="">Choose a subject</option>{subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{subjects.length === 0 && <small><Link to="/subjects" onClick={() => setCreateModalOpen(false)}>Add a subject first</Link></small>}</label><label>Grade level<Input placeholder="Grade 10" {...createForm.register('grade_level')} /></label><label className="approval-field"><input type="checkbox" {...createForm.register('enrollment_requires_approval')} /> Require approval for enrollment</label><div className="class-create-submit"><Button disabled={busy || subjects.length === 0}><Plus size={15} /> {busy ? 'Creating class...' : 'Create class'}</Button></div></form></Dialog>}
    {isStudent && studentTab === 'requests' ? null : <>{classes.length > 0 && <div className="student-class-toolbar"><label><Search size={17} /><input type="search" value={classSearch} onChange={event => setClassSearch(event.target.value)} placeholder={isStudent ? "Search your classes" : "Search classes you teach"} aria-label={isStudent ? "Search your classes" : "Search classes you teach"} /></label><select className="class-status-filter" aria-label="Filter classes by status" value={classStatusFilter} onChange={event => setClassStatusFilter(event.target.value as typeof classStatusFilter)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">{isStudent ? "Inactive" : "Archived"}</option></select><div className="class-filter-summary" aria-live="polite"><span>Showing {searchedClasses.length} of {classes.length} {classes.length === 1 ? "class" : "classes"}</span>{hasClassFilters && <button type="button" onClick={() => { setClassSearch(''); setClassStatusFilter('all') }}>Clear filters</button>}</div></div>}{loading ? isStudent ? <div className="student-class-skeleton-grid" role="status" aria-label="Loading your classes"><span className="sr-only">Loading your classes</span>{[0, 1, 2].map(item => <div className="student-class-skeleton-card" key={item}><Skeleton className="student-skeleton-icon" /><Skeleton className="student-skeleton-title" /><Skeleton className="student-skeleton-line" /><Skeleton className="student-skeleton-footer" /></div>)}</div> : <div className="empty-state"><div className="loading-mark" /><p>Loading your classes…</p></div> : classes.length === 0 ? <div className={`empty-state${isStudent ? ' student-no-classes' : ''}`}><div className="empty-icon"><BookOpen size={22} /></div><h2>{isStudent ? 'Your classes will show up here' : 'No classes yet'}</h2><p>{isStudent ? 'Ask your teacher for the class enrollment code, then enter it to join. If your class requires approval, you can track the request in the Requests tab.' : 'Create your first class and share its enrollment code with students.'}</p>{isStudent && <Button type="button" onClick={() => { setError(''); joinForm.reset(); joinForm.clearErrors(); setJoinModalOpen(true) }}><Plus size={15} /> Enter class code</Button>}</div> : <div className="class-grid">{searchedClasses.length === 0 ? <div className="student-classes-empty"><Search size={19} /><strong>No matching classes</strong><p>Try another search or status, or clear filters.</p><Button type="button" variant="outline" size="sm" onClick={() => { setClassSearch(''); setClassStatusFilter('all') }}>Clear filters</Button></div> : searchedClasses.map(item => <article className={`class-card${isStudent ? ' student-class-card' : ''}`} key={item.id}><div className="class-card-banner"><div className="class-subject-mark"><BookOpen size={18} /></div><Badge variant={item.is_active ? 'success' : 'secondary'} className="class-status-badge">{item.is_active ? 'Active' : 'Inactive'}</Badge>{isTeacher && <button type="button" className="class-details-trigger" aria-label={`View details for ${item.name}`} title="Subject and class details" onClick={() => setDetailsClass(item)}><Info size={16} /></button>}</div><div className="class-card-body"><h2>{item.name}</h2><p>{[subjectName(item.subject_id), item.section && `Section ${item.section}`, item.room && `Room ${item.room}`].filter(Boolean).join(' · ')}</p><div className="class-card-meta"><span><Users size={15} /> Class</span>{isStudent ? <Badge variant="success" className="student-enrolled-pill">Enrolled</Badge> : <span className="class-code">{item.enrollment_code}</span>}</div><Link className="class-open-link" to={`/classes/${item.id}`}>Open class <BookOpen size={14} /></Link>{(isTeacher || profile.role === 'super_admin') && <div className="class-actions"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void copyCode(item.enrollment_code)}><Copy size={13} /> Copy code</Button>{isTeacher && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void shareClassInvite(item)}><Share2 size={13} /> Share invite</Button>}<Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmAction({ kind: 'regenerate', item })}><RefreshCw size={13} /> Regenerate</Button>{isTeacher && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => beginEditClass(item)}><Edit3 size={13} /> Edit details</Button>}</div>}{isTeacher && <div className="class-actions class-destructive-actions"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirmAction({ kind: item.is_active ? 'archive' : 'reopen', item })}>{item.is_active ? <><Archive size={13} /> Archive class</> : <><RefreshCw size={13} /> Reopen class</>}</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmAction({ kind: 'delete', item })}><Trash2 size={13} /> Delete class</Button></div>}{isStudent && <div className="class-actions"><Button type="button" variant="ghost" size="sm" className="student-leave-class-button" disabled={busy} onClick={() => setConfirmAction({ kind: 'leave', item })}><LogOut size={14} /> Leave class</Button></div>}</div></article>)}</div>}</>}
    <Dialog open={Boolean(detailsClass)} onOpenChange={open => { if (!open) setDetailsClass(null) }} className="student-join-modal class-details-modal" ariaLabelledBy="class-details-title">
      {detailsClass && <><button type="button" className="student-join-close" aria-label="Close subject details" onClick={() => setDetailsClass(null)}><X size={19} /></button><span className="student-join-icon"><BookOpen size={20} /></span><span className="section-kicker">SUBJECT & CLASS</span><h2 id="class-details-title">{subjectName(detailsClass.subject_id)}</h2><p className="class-details-subtitle">{detailsClass.name}</p><div className="class-details-grid"><div><span>Subject</span><strong>{subjectName(detailsClass.subject_id)}</strong></div><div><span>Class</span><strong>{detailsClass.name}</strong></div><div><span>Section</span><strong>{detailsClass.section || 'Not set'}</strong></div><div><span>Room</span><strong>{detailsClass.room || 'Not set'}</strong></div><div><span>Status</span><strong>{detailsClass.is_active ? 'Active' : 'Archived'}</strong></div><div><span>New student access</span><strong>{detailsClass.enrollment_requires_approval ? 'Teacher approval required' : 'Join by class code'}</strong></div></div><div className="class-details-code"><span>CLASS CODE</span><strong>{detailsClass.enrollment_code}</strong><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void copyCode(detailsClass.enrollment_code)}><Copy size={14} /> Copy code</Button></div><div className="class-details-actions"><Button type="button" variant="outline" onClick={() => setDetailsClass(null)}>Close</Button><Link className="button button-primary" to={`/classes/${detailsClass.id}`} onClick={() => setDetailsClass(null)}>Open class <ArrowRight size={15} /></Link></div></>}
    </Dialog>
    <Dialog open={Boolean(editingClass)} onOpenChange={open => { if (!open && !busy) setEditingClass(null) }} className="student-join-modal class-edit-modal" closeOnBackdrop={!busy} ariaLabelledBy="class-edit-title">
      <button type="button" className="student-join-close" aria-label="Close edit class dialog" disabled={busy} onClick={() => setEditingClass(null)}><X size={19} /></button>
      <span className="student-join-icon"><Edit3 size={20} /></span><span className="section-kicker">CLASS DETAILS</span><h2 id="class-edit-title">Edit class</h2><p>Update the class name, section, or room. Students will see the changes in their class list.</p>
      {classEditError && <div className="inline-error" role="alert">{classEditError}</div>}
      <form className="class-edit-form" onSubmit={saveClassEdit}>
        <Label>Class name<Input autoComplete="off" maxLength={100} {...editForm.register('name')} />{editForm.formState.errors.name && <span className="field-error">{editForm.formState.errors.name.message}</span>}</Label>
        <Label>Section<Input autoComplete="off" maxLength={100} {...editForm.register('section')} /></Label>
        <Label>Room<Input autoComplete="off" maxLength={100} {...editForm.register('room')} /></Label>
        <Label>Subject<select className="class-edit-subject" {...editForm.register('subject_id')}><option value="">No subject</option>{subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></Label>
        <label className="class-edit-approval"><input type="checkbox" {...editForm.register('enrollment_requires_approval')} /><span><strong>Require approval for new students</strong><small>Only future join attempts are affected. Pending requests and current enrollments stay unchanged.</small></span></label>
        <div className="class-edit-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setEditingClass(null)}>Cancel</Button><Button disabled={busy}>{busy ? 'Saving…' : 'Save changes'} <ArrowRight size={15} /></Button></div>
      </form>
    </Dialog>    <Dialog open={joinModalOpen && isStudent} onOpenChange={setJoinModalOpen} className="student-join-modal" closeOnBackdrop={!busy} ariaLabelledBy="student-join-title">
      <button type="button" className="student-join-close" aria-label="Close join class dialog" disabled={busy} onClick={() => setJoinModalOpen(false)}><X size={19} /></button>
      <span className="student-join-icon"><Users size={20} /></span><span className="section-kicker">CLASS ENROLLMENT</span><h2 id="student-join-title">Join a class</h2><p>Enter the enrollment code your teacher shared with you.</p>
      {error && <div className="classroom-load-error" role="alert"><span>{error}</span>{loadFailed && <Button type="button" variant="outline" size="sm" disabled={refreshing} onClick={() => void load()}><RefreshCw size={14} />{refreshing ? 'Refreshing…' : 'Try again'}</Button>}</div>}
      <form className="join-form student-join-modal-form" onSubmit={joinClass}><Label>Class enrollment code<Input placeholder="QUOR-8X29K" autoCapitalize="characters" autoComplete="off" {...joinForm.register('code')} />{joinForm.formState.errors.code && <span className="field-error">{joinForm.formState.errors.code.message}</span>}</Label><Button disabled={busy}>{busy ? 'Joining…' : 'Join class'} <ArrowRight size={15} /></Button></form>
    </Dialog>{confirmAction && <div className="class-confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setConfirmAction(null) }}><section className="class-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="class-confirm-title"><span className="section-kicker">PLEASE CONFIRM</span><h2 id="class-confirm-title">{confirmAction.kind === 'delete' ? 'Delete this class?' : confirmAction.kind === 'cancel' ? 'Cancel join request?' : confirmAction.kind === 'archive' ? 'Archive this class?' : confirmAction.kind === 'reopen' ? 'Reopen this class?' : confirmAction.kind === 'regenerate' ? 'Change the enrollment code?' : 'Leave this class?'}</h2><p>{confirmAction.kind === 'delete' ? <>Permanently delete <strong>{confirmAction.item.name}</strong>? Its classwork, submissions, quizzes, attendance, and grade records will also be deleted. This cannot be undone.</> : confirmAction.kind === 'cancel' ? <>Cancel your request to join <strong>{confirmAction.request.class_name}</strong>? You can request to join again with the class code.</> : confirmAction.kind === 'archive' ? <>Archive <strong>{confirmAction.item.name}</strong>? Students will lose access and its code will stop accepting new joins. Classwork, attendance, and grade records will be kept.</> : confirmAction.kind === 'reopen' ? <>Reopen <strong>{confirmAction.item.name}</strong>? Enrolled students will regain access, and new students can join according to the approval setting.</> : confirmAction.kind === 'regenerate' ? <>Create a new code for <strong>{confirmAction.item.name}</strong>? The current code will stop working immediately. Students already enrolled will keep access.</> : <>Leave <strong>{confirmAction.item.name}</strong>? You will lose access until you join again using the class code.</>}</p><div className="class-confirm-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmAction(null)}>Cancel</Button><Button type="button" className="class-confirm-destructive" disabled={busy} onClick={() => confirmAction.kind === 'delete' ? void deleteClass(confirmAction.item) : confirmAction.kind === 'cancel' ? void cancelEnrollmentRequest(confirmAction.request) : confirmAction.kind === 'archive' || confirmAction.kind === 'reopen' ? void setClassActive(confirmAction.item, confirmAction.kind === 'reopen') : confirmAction.kind === 'regenerate' ? void regenerate(confirmAction.item) : void leaveClass(confirmAction.item)}>{busy ? 'Working…' : confirmAction.kind === 'delete' ? 'Delete class' : confirmAction.kind === 'cancel' ? 'Cancel request' : confirmAction.kind === 'archive' ? 'Archive class' : confirmAction.kind === 'reopen' ? 'Reopen class' : confirmAction.kind === 'regenerate' ? 'Change code' : 'Leave class'}</Button></div></section></div>}</div>
}



