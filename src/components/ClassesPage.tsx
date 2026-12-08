import { useCallback, useEffect, useState } from 'react'
import { BookOpen, Copy, LogOut, Plus, RefreshCw, Trash2, Users, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { supabase } from '../lib/supabase'
import { Link } from 'react-router-dom'
import { Button } from './ui/button'
import { Input } from './ui/input'

type Role = 'super_admin' | 'teacher' | 'student'
type ClassRow = { id: string; name: string; section: string | null; subject_id: string | null; room: string | null; enrollment_code: string; is_active: boolean; teacher_id: string }
type Option = { id: string; name: string }
type EnrollmentRequest = { class_id: string; class_name: string; enrollment_status: 'pending' | 'rejected'; requested_at: string }
const classSchema = z.object({ name: z.string().trim().min(2).max(100), section: z.string(), room: z.string(), grade_level: z.string(), description: z.string(), subject_id: z.string().min(1, 'Choose a subject.'), enrollment_requires_approval: z.boolean() })
type ClassValues = z.infer<typeof classSchema>
const joinSchema = z.object({ code: z.string().trim().regex(/^QUOR-[A-Z0-9]{5,8}$/i, 'Enter a class code such as QUOR-8X29K.') })
type JoinValues = z.infer<typeof joinSchema>

export function ClassesPage({ profile }: { profile: { id: string; role: Role } }) {
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [subjects, setSubjects] = useState<Option[]>([])
  const [requests, setRequests] = useState<EnrollmentRequest[]>([])
  const [requestsError, setRequestsError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const createForm = useForm<ClassValues>({ resolver: zodResolver(classSchema), defaultValues: { name: '', section: '', room: '', grade_level: '', description: '', subject_id: '', enrollment_requires_approval: false } })
  const joinForm = useForm<JoinValues>({ resolver: zodResolver(joinSchema), defaultValues: { code: '' } })
  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    setError(''); setRequestsError('')
    const [classResult, subjectResult] = await Promise.all([
      supabase.from('classes').select('id,name,section,subject_id,room,enrollment_code,is_active,teacher_id').order('created_at', { ascending: false }),
      supabase.from('subjects').select('id,name').order('name'),
    ])
    const failure = classResult.error || subjectResult.error
    if (failure) setError(failure.message)
    else {
      setClasses((classResult.data ?? []) as ClassRow[]); setSubjects((subjectResult.data ?? []) as Option[])
    }
    if (profile.role === 'student') {
      const { data: requestData, error: requestError } = await supabase.rpc('get_my_class_enrollment_requests')
      if (requestError) { setRequests([]); setRequestsError('Could not load previous requests. Apply Supabase SQL step 48 to enable request history.') }
      else setRequests((requestData ?? []) as EnrollmentRequest[])
    } else setRequests([])
    setLoading(false)
  }, [profile.id, profile.role])
  useEffect(() => {
    void load()
    if (!supabase || profile.role !== 'student') return
    const client = supabase
    const channel = client.channel(`class-enrollments-${profile.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'class_enrollments', filter: `student_id=eq.${profile.id}` }, () => void load())
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [load, profile.id, profile.role])
  const createClass = createForm.handleSubmit(async values => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { error: createError } = await supabase.from('classes').insert({
      teacher_id: profile.id, name: values.name, section: values.section || null, room: values.room || null,
      grade_level: values.grade_level || null, description: values.description || null,
      subject_id: values.subject_id || null, enrollment_requires_approval: values.enrollment_requires_approval,
    })
    setBusy(false)
    if (createError) setError(createError.message)
    else { createForm.reset(); setNotice('Class created. Share its enrollment code with students.'); await load() }
  })
  const joinClass = joinForm.handleSubmit(async ({ code }) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { data, error: joinError } = await supabase.rpc('join_class_with_code', { class_code: code.trim().toUpperCase() })
    setBusy(false)
    if (joinError) setError(joinError.message)
    else {
      const state = data?.[0]?.enrollment_status
      setNotice(state === 'pending' ? 'Request sent. Your teacher must approve your enrollment.' : state === 'enrolled' ? 'You are enrolled in the class.' : `Your enrollment is currently ${state ?? 'updated'}.`)
      joinForm.reset(); await load()
    }
  })
  const cancelEnrollmentRequest = async (request: EnrollmentRequest) => {
    if (!supabase || request.enrollment_status !== 'pending' || !window.confirm(`Cancel your request to join ${request.class_name}? You can request to join again with the class code.`)) return
    setBusy(true); setError(''); setNotice('')
    const { error: cancelError } = await supabase.rpc('leave_class_enrollment', { target_class: request.class_id })
    setBusy(false)
    if (cancelError) setError(cancelError.message)
    else { setNotice(`Your request to join ${request.class_name} was canceled.`); await load() }
  }
  const regenerate = async (item: ClassRow) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { data, error: regenError } = await supabase.rpc('regenerate_class_enrollment_code', { target_class: item.id })
    setBusy(false)
    if (regenError) setError(regenError.message)
    else { setClasses(prev => prev.map(row => row.id === item.id ? { ...row, enrollment_code: data as string } : row)); setNotice('Enrollment code regenerated.') }
  }
  const copyCode = async (code: string) => {
    try { await navigator.clipboard.writeText(code); setNotice('Enrollment code copied.') }
    catch { setError('Could not access clipboard. Select and copy the code manually.') }
  }
  const leaveClass = async (item: ClassRow) => {
    if (!supabase || !window.confirm(`Leave ${item.name}${item.section ? ` · Section ${item.section}` : ''}? You will lose access to this class until you join again with its class code.`)) return
    setBusy(true); setError(''); setNotice('')
    const { error: leaveError } = await supabase.rpc('leave_class_enrollment', { target_class: item.id })
    setBusy(false)
    if (leaveError) setError(leaveError.message)
    else { setNotice(`You left ${item.name}.`); await load() }
  }
  const deleteClass = async (item: ClassRow) => {
    if (!supabase || !isTeacher || !window.confirm(`Permanently delete ${item.name}${item.section ? ` · Section ${item.section}` : ''}? This also deletes its classwork, submissions, quizzes, attendance, and grade records. This cannot be undone.`)) return
    setBusy(true); setError(''); setNotice('')
    const { error: deleteError } = await supabase.from('classes').delete().eq('id', item.id).eq('teacher_id', profile.id)
    setBusy(false)
    if (deleteError) setError(deleteError.message)
    else { setNotice(`Class ${item.name} was deleted.`); await load() }
  }
  const subjectName = (id: string | null) => subjects.find(s => s.id === id)?.name ?? 'Class workspace'
  const isTeacher = profile.role === 'teacher'
  const isStudent = profile.role === 'student'
  return <div className="page-content"><div className="welcome-row page-title-row"><div><div className="eyebrow eyebrow-dark">MY TEACHING SPACE</div><h1>My classes</h1><p>{isStudent ? 'Your classes and learning activities in one place.' : 'Create classes for your students and manage their learning activities.'}</p></div><Button variant="outline" onClick={() => void load()} disabled={busy}><RefreshCw size={15} /> Refresh</Button></div>{error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {isStudent && requestsError && <div className="inline-error" role="status">{requestsError}</div>}
    {isStudent && requests.length > 0 && <section className="student-enrollment-requests"><header><div><span className="section-kicker">JOIN REQUESTS</span><h2>Enrollment status</h2></div><span>{requests.length}</span></header><div className="student-enrollment-request-list">{requests.map(request => <article key={request.class_id}><div><strong>{request.class_name}</strong><small>Requested {new Date(request.requested_at).toLocaleDateString()}</small></div><span className={`student-enrollment-status ${request.enrollment_status}`}>{request.enrollment_status === 'pending' ? 'Awaiting teacher' : 'Declined'}</span><p>{request.enrollment_status === 'pending' ? 'Your teacher will review this request. This class will appear in My Classes after approval.' : 'If you still want to join, enter the class code again below to send a new request.'}</p>{request.enrollment_status === 'pending' && <Button type="button" variant="outline" size="sm" className="student-cancel-request" disabled={busy} onClick={() => void cancelEnrollmentRequest(request)}><X size={14} /> Cancel request</Button>}</article>)}</div></section>}
    {isTeacher && <section className="panel class-create-panel"><div className="admin-heading"><div className="panel-mark"><Plus size={18} /></div><div><span className="section-kicker">TEACHER TOOLS</span><h2>Create a class</h2></div></div><form className="class-form" onSubmit={createClass}><label>Class name<Input placeholder="Biology 10" {...createForm.register('name')} />{createForm.formState.errors.name && <span className="field-error">{createForm.formState.errors.name.message}</span>}</label><label>Section<Input placeholder="Section A" {...createForm.register('section')} /></label><label>Room<Input placeholder="Room 204" {...createForm.register('room')} /></label><label>Subject<select {...createForm.register('subject_id')}><option value="">Choose a subject</option>{subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{subjects.length === 0 && <small><Link to="/subjects">Add a subject first</Link></small>}</label><label>Grade level<Input placeholder="Grade 10" {...createForm.register('grade_level')} /></label><label className="approval-field"><input type="checkbox" {...createForm.register('enrollment_requires_approval')} /> Require approval for enrollment</label><Button disabled={busy || subjects.length === 0}><Plus size={15} /> Create class</Button></form></section>}
    {isStudent && <section className="panel join-panel"><div className="admin-heading"><div className="panel-mark"><Users size={18} /></div><div><span className="section-kicker">STUDENT TOOLS</span><h2>Join a class</h2></div></div><form className="join-form" onSubmit={joinClass}><label>Class enrollment code<Input placeholder="QUOR-8X29K" autoCapitalize="characters" {...joinForm.register('code')} />{joinForm.formState.errors.code && <span className="field-error">{joinForm.formState.errors.code.message}</span>}</label><Button disabled={busy}>Join class</Button></form></section>}
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading your classes…</p></div> : classes.length === 0 ? <div className="empty-state"><div className="empty-icon"><BookOpen size={22} /></div><h2>No classes yet</h2><p>{isStudent ? 'Join a class with the enrollment code from your teacher.' : 'Create a subject above, then build your first class and share its enrollment code with students.'}</p></div> : <div className="class-grid">{classes.map(item => <article className="class-card" key={item.id}><div className="class-card-banner"><div className="class-subject-mark"><BookOpen size={18} /></div><span className={item.is_active ? 'active-label' : 'inactive-label'}>{item.is_active ? 'ACTIVE' : 'INACTIVE'}</span></div><div className="class-card-body"><h2>{item.name}</h2><p>{[subjectName(item.subject_id), item.section && `Section ${item.section}`, item.room && `Room ${item.room}`].filter(Boolean).join(' · ')}</p><div className="class-card-meta"><span><Users size={15} /> Class</span><span className="class-code">{item.enrollment_code}</span></div><Link className="class-open-link" to={`/classes/${item.id}`}>Open class <BookOpen size={14} /></Link>{(isTeacher || profile.role === 'super_admin') && <div className="class-actions"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void copyCode(item.enrollment_code)}><Copy size={13} /> Copy code</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void regenerate(item)}><RefreshCw size={13} /> Regenerate</Button></div>}{isTeacher && <div className="class-actions class-destructive-actions"><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void deleteClass(item)}><Trash2 size={13} /> Delete class</Button></div>}{isStudent && <div className="class-actions"><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void leaveClass(item)}><LogOut size={13} /> Leave class</Button></div>}</div></article>)}</div>}</div>
}



