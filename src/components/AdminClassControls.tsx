import { useCallback, useEffect, useState } from 'react'
import { BookOpen, Check, Edit3, Pause, Play, Plus, RefreshCw, UserRound, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'

type ClassItem = { id: string; name: string; teacher_id: string; subject_id: string | null; academic_year_id: string | null; semester_id: string | null; section: string | null; room: string | null; grade_level: string | null; description: string | null; enrollment_requires_approval: boolean; is_active: boolean; archived_at: string | null; enrollment_code: string }
type Enrollment = { id: string; class_id: string; student_id: string; status: string; requested_at: string; enrolled_at: string | null }
type Profile = { id: string; first_name: string; last_name: string; student_number: string | null; role: string; is_active: boolean }
type Option = { id: string; name: string }
const editSchema = z.object({ name: z.string().trim().min(2).max(100), teacher_id: z.string().uuid('Choose a teacher.'), subject_id: z.string(), academic_year_id: z.string(), semester_id: z.string(), section: z.string().max(80), room: z.string().max(80), grade_level: z.string().max(80), description: z.string().max(1000), enrollment_requires_approval: z.boolean() })
type EditValues = z.infer<typeof editSchema>
const createSchema = editSchema
type CreateValues = z.infer<typeof createSchema>

export function AdminClassControls() {
  const [classes, setClasses] = useState<ClassItem[]>([])
  const [requests, setRequests] = useState<Enrollment[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [subjects, setSubjects] = useState<Option[]>([])
  const [years, setYears] = useState<Option[]>([])
  const [semesters, setSemesters] = useState<Option[]>([])
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<ClassItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const form = useForm<EditValues>({ resolver: zodResolver(editSchema) })
  const createForm = useForm<CreateValues>({ resolver: zodResolver(createSchema), defaultValues: { name: '', teacher_id: '', subject_id: '', academic_year_id: '', semester_id: '', section: '', room: '', grade_level: '', description: '', enrollment_requires_approval: true } })
  const load = useCallback(async () => {
    if (!supabase) return
    setError('')
    const [classResult, requestResult, profileResult, subjectResult, yearResult, semesterResult, codeResult] = await Promise.all([
      supabase.from('classes').select('id,name,teacher_id,subject_id,academic_year_id,semester_id,section,room,grade_level,description,enrollment_requires_approval,is_active,archived_at').order('created_at', { ascending: false }),
      supabase.from('class_enrollments').select('id,class_id,student_id,status,requested_at,enrolled_at').order('requested_at', { ascending: false }),
      supabase.from('profiles').select('id,first_name,last_name,student_number,role,is_active'),
      supabase.from('subjects').select('id,name').order('name'),
      supabase.from('academic_years').select('id,name').order('starts_on', { ascending: false }),
      supabase.from('semesters').select('id,name').order('starts_on', { ascending: false }),
      supabase.rpc('get_my_class_enrollment_codes', { target_class_ids: null }),
    ])
    const failure = classResult.error || requestResult.error || profileResult.error || subjectResult.error || yearResult.error || semesterResult.error
    if (codeResult.error) { setError('Apply Supabase SQL step 91 to load class invitation codes securely.'); return }
    if (failure) { setError(failure.message); return }
    const enrollmentCodes = new Map(((codeResult.data ?? []) as { class_id: string; enrollment_code: string }[]).map(row => [row.class_id, row.enrollment_code]))
    setClasses((classResult.data ?? []).map(row => ({ ...row, enrollment_code: enrollmentCodes.get(row.id) ?? '' })) as ClassItem[]); setRequests((requestResult.data ?? []) as Enrollment[])
    setProfiles((profileResult.data ?? []) as Profile[]); setSubjects((subjectResult.data ?? []) as Option[])
    setYears((yearResult.data ?? []) as Option[]); setSemesters((semesterResult.data ?? []) as Option[])
  }, [])
  useEffect(() => { void load() }, [load])
  const beginEdit = (item: ClassItem) => {
    setEditing(item); setError('')
    form.reset({ name: item.name, teacher_id: item.teacher_id, subject_id: item.subject_id ?? '', academic_year_id: item.academic_year_id ?? '', semester_id: item.semester_id ?? '', section: item.section ?? '', room: item.room ?? '', grade_level: item.grade_level ?? '', description: item.description ?? '', enrollment_requires_approval: item.enrollment_requires_approval })
  }
  const saveClass = form.handleSubmit(async values => {
    if (!supabase || !editing) return
    setBusy(true); setError(''); setNotice('')
    const { error: saveError } = await supabase.rpc('admin_update_class', {
      target_class: editing.id, next_name: values.name, next_teacher: values.teacher_id,
      next_subject: values.subject_id || null, next_year: values.academic_year_id || null,
      next_semester: values.semester_id || null, next_section: values.section, next_room: values.room,
      next_grade_level: values.grade_level, next_description: values.description,
      next_approval: values.enrollment_requires_approval,
    })
    setBusy(false)
    if (saveError) setError(saveError.message)
    else { setEditing(null); setNotice('Class details updated and recorded.'); await load() }
  })
  const createClass = createForm.handleSubmit(async values => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { error: createError } = await supabase.rpc('admin_create_class', {
      target_teacher: values.teacher_id, class_name: values.name, next_subject: values.subject_id || null,
      next_year: values.academic_year_id || null, next_semester: values.semester_id || null,
      next_section: values.section, next_room: values.room, next_grade_level: values.grade_level,
      next_description: values.description, next_approval: values.enrollment_requires_approval,
    })
    setBusy(false)
    if (createError) setError(createError.message)
    else { createForm.reset(); setCreating(false); setNotice('Class created and assigned. Find its enrollment code in the class list.'); await load() }
  })
  const updateRequest = async (item: Enrollment, approve: boolean) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { error: actionError } = await supabase.rpc('admin_review_enrollment', { target_enrollment: item.id, approve })
    setBusy(false)
    if (actionError) setError(actionError.message); else { setNotice(approve ? 'Enrollment approved.' : 'Enrollment request rejected.'); await load() }
  }
  const toggleClass = async (item: ClassItem) => {
    if (!supabase) return
    const active = !item.is_active
    setBusy(true); setError(''); setNotice('')
    const { error: actionError } = await supabase.rpc('set_class_active', { target_class: item.id, make_active: active })
    setBusy(false)
    if (actionError) setError(actionError.message); else { setNotice(active ? 'Class reopened.' : 'Class archived.'); await load() }
  }
  const personName = (id: string) => { const p = profiles.find(row => row.id === id); return p ? [p.first_name,p.last_name].filter(Boolean).join(' ') || 'Account' : 'Account' }
  const pending = requests.filter(row => row.status === 'pending')
  const matching = classes.filter(item => `${item.name} ${personName(item.teacher_id)} ${item.enrollment_code}`.toLowerCase().includes(search.trim().toLowerCase()))
  return <section className="panel admin-classes"><div className="admin-heading"><div className="panel-mark"><BookOpen size={18} /></div><div><span className="section-kicker">CLASS OVERSIGHT</span><h2>Classes & enrollment</h2></div><Button className="admin-refresh" variant="outline" size="sm" disabled={busy} onClick={() => void load()}><RefreshCw size={13} /> Refresh</Button></div>{error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    <div className="admin-create-class-heading"><div><strong>Create a class</strong><span>Choose an active teacher and the class academic details.</span></div><Button className={`admin-new-class-button ${creating ? 'is-open' : ''}`} type="button" variant={creating ? 'outline' : 'secondary'} aria-expanded={creating} aria-controls="admin-create-class-form" size="sm" onClick={() => setCreating(value => !value)}>{creating ? <><X size={15} /> Close form</> : <><Plus size={16} /> New class</>}</Button></div>
    {creating && <form id="admin-create-class-form" className="admin-create-class-form" onSubmit={createClass}><label>Class name<Input placeholder="Biology 10" {...createForm.register('name')} />{createForm.formState.errors.name && <span className="field-error">{createForm.formState.errors.name.message}</span>}</label><label>Assigned teacher<select {...createForm.register('teacher_id')}><option value="">Choose an active teacher</option>{profiles.filter(p => p.role === 'teacher' && p.is_active).map(p => <option key={p.id} value={p.id}>{personName(p.id)}</option>)}</select>{createForm.formState.errors.teacher_id && <span className="field-error">{createForm.formState.errors.teacher_id.message}</span>}</label><label>Subject<select {...createForm.register('subject_id')}><option value="">No subject</option>{subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Academic year<select {...createForm.register('academic_year_id')}><option value="">No year</option>{years.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Semester<select {...createForm.register('semester_id')}><option value="">No semester</option>{semesters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Section<Input placeholder="Section A" {...createForm.register('section')} /></label><label>Room<Input placeholder="Room 204" {...createForm.register('room')} /></label><label>Grade level<Input placeholder="Grade 10" {...createForm.register('grade_level')} /></label><label className="approval-field"><input type="checkbox" {...createForm.register('enrollment_requires_approval')} /> Require approval for student enrollment</label><div className="admin-create-class-actions"><Button disabled={busy}><Plus size={14} /> {busy ? 'Creating…' : 'Create class'}</Button></div></form>}
    {editing && <form className="class-edit-form" onSubmit={saveClass}><div className="class-edit-title"><div><span className="section-kicker">EDIT CLASS</span><h3>{editing.name}</h3></div><button type="button" className="icon-button" aria-label="Cancel editing" onClick={() => setEditing(null)}><X size={17} /></button></div><label>Class name<Input {...form.register('name')} /></label>{form.formState.errors.name && <span className="field-error">{form.formState.errors.name.message}</span>}<label>Assigned teacher<select {...form.register('teacher_id')}><option value="">Choose a teacher</option>{profiles.filter(p => p.role === 'teacher' && p.is_active).map(p => <option key={p.id} value={p.id}>{personName(p.id)}</option>)}</select>{form.formState.errors.teacher_id && <span className="field-error">{form.formState.errors.teacher_id.message}</span>}</label><div className="class-edit-grid"><label>Subject<select {...form.register('subject_id')}><option value="">No subject</option>{subjects.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Academic year<select {...form.register('academic_year_id')}><option value="">No year</option>{years.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Semester<select {...form.register('semester_id')}><option value="">No semester</option>{semesters.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Section<Input {...form.register('section')} /></label><label>Room<Input {...form.register('room')} /></label><label>Grade level<Input {...form.register('grade_level')} /></label></div><label>Description<Input {...form.register('description')} /></label><label className="approval-field"><input type="checkbox" {...form.register('enrollment_requires_approval')} /> Require approval for enrollment</label><Button disabled={busy}><Check size={14} /> Save changes</Button></form>}
    <label className="class-search">Search classes <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Class, teacher, or code" /></label><div className="admin-class-list">{matching.length === 0 ? <div className="admin-empty">No classes match this search.</div> : matching.map(item => <div className="admin-class-row" key={item.id}><div className="admin-class-summary"><BookOpen size={16} /><div><strong>{item.name}</strong><span>{personName(item.teacher_id)} · {item.enrollment_code} · {item.is_active ? 'Active' : 'Archived'}</span></div></div><div className="admin-class-actions"><Button variant="outline" size="sm" disabled={busy} onClick={() => beginEdit(item)}><Edit3 size={13} /> Edit</Button><Button variant={item.is_active ? 'outline' : 'secondary'} size="sm" disabled={busy} onClick={() => void toggleClass(item)}>{item.is_active ? <><Pause size={13} /> Archive</> : <><Play size={13} /> Reopen</>}</Button></div></div>)}</div><div className="request-heading"><div><span className="section-kicker">PENDING REVIEW</span><h3>Enrollment requests</h3></div><span className="request-count">{pending.length}</span></div><div className="admin-request-list">{pending.length === 0 ? <div className="admin-empty">No enrollment requests need review.</div> : pending.map(request => <div className="admin-request-row" key={request.id}><div className="request-person"><div className="request-avatar"><UserRound size={16} /></div><div><strong>{personName(request.student_id)}</strong><span>{classes.find(c => c.id === request.class_id)?.name ?? 'Class'} · Requested {new Date(request.requested_at).toLocaleDateString()}</span></div></div><div className="request-actions"><Button size="sm" disabled={busy} onClick={() => void updateRequest(request, true)}><Check size={13} /> Approve</Button><Button variant="outline" size="sm" disabled={busy} onClick={() => void updateRequest(request, false)}><X size={13} /> Reject</Button></div></div>)}</div></section>
}

