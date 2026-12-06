import { useCallback, useEffect, useState } from 'react'
import { BookOpen, CalendarDays, Plus, RefreshCw, Trash2, Users } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { AcademicPeriods } from './AcademicPeriods'
import { AdminClassControls } from './AdminClassControls'
import { UserManagement } from './UserManagement'

type Year = { id: string; name: string; starts_on: string; ends_on: string; is_current: boolean }
type Subject = { id: string; name: string; code: string | null; description: string | null }
const yearSchema = z.object({ name: z.string().trim().min(3).max(40), starts_on: z.string().min(1), ends_on: z.string().min(1) }).refine(v => v.ends_on > v.starts_on, { message: 'End date must be after the start date.', path: ['ends_on'] })
type YearValues = z.infer<typeof yearSchema>
const subjectSchema = z.object({ name: z.string().trim().min(2).max(80), code: z.string().trim().max(20), description: z.string().trim().max(300) })
type SubjectValues = z.infer<typeof subjectSchema>

export function AdministrationPage() {
  const [userId, setUserId] = useState('')
  const [years, setYears] = useState<Year[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [counts, setCounts] = useState({ teachers: 0, students: 0, classes: 0 })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const yearForm = useForm<YearValues>({ resolver: zodResolver(yearSchema), defaultValues: { name: '', starts_on: '', ends_on: '' } })
  const subjectForm = useForm<SubjectValues>({ resolver: zodResolver(subjectSchema), defaultValues: { name: '', code: '', description: '' } })
  const load = useCallback(async () => {
    if (!supabase) return
    setError('')
    const [yearResult, subjectResult, teacherResult, studentResult, classResult] = await Promise.all([
      supabase.from('academic_years').select('id,name,starts_on,ends_on,is_current').order('starts_on', { ascending: false }),
      supabase.from('subjects').select('id,name,code,description').order('name'),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'teacher'),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
      supabase.from('classes').select('id', { count: 'exact', head: true }),
    ])
    const failure = yearResult.error || subjectResult.error || teacherResult.error || studentResult.error || classResult.error
    if (failure) setError(failure.message)
    else {
      setYears((yearResult.data ?? []) as Year[]); setSubjects((subjectResult.data ?? []) as Subject[])
      setCounts({ teachers: teacherResult.count ?? 0, students: studentResult.count ?? 0, classes: classResult.count ?? 0 })
    }
  }, [])
  useEffect(() => {
    void load()
    void supabase?.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? ''))
  }, [load])
  const createYear = yearForm.handleSubmit(async values => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { error: insertError } = await supabase.from('academic_years').insert(values)
    setBusy(false)
    if (insertError) setError(insertError.message)
    else { yearForm.reset(); setNotice('Academic year added.'); await load() }
  })
  const createSubject = subjectForm.handleSubmit(async values => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { error: insertError } = await supabase.from('subjects').insert({ name: values.name, code: values.code || null, description: values.description || null })
    setBusy(false)
    if (insertError) setError(insertError.message)
    else { subjectForm.reset(); setNotice('Subject added.'); await load() }
  })
  const remove = async (table: 'academic_years' | 'subjects', id: string) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { error: deleteError } = await supabase.from(table).delete().eq('id', id)
    setBusy(false)
    if (deleteError) setError(deleteError.message)
    else { setNotice(table === 'subjects' ? 'Subject removed.' : 'Academic year removed.'); await load() }
  }
  const setCurrentYear = async (year: Year) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    if (year.is_current) {
      const { error: updateError } = await supabase.from('academic_years').update({ is_current: false }).eq('id', year.id)
      if (updateError) setError(updateError.message)
    } else {
      const { error: clearError } = await supabase.from('academic_years').update({ is_current: false }).eq('is_current', true)
      if (clearError) { setError(clearError.message); setBusy(false); return }
      const { error: updateError } = await supabase.from('academic_years').update({ is_current: true }).eq('id', year.id)
      if (updateError) setError(updateError.message); else setNotice(`${year.name} is now the current academic year.`)
    }
    setBusy(false); await load()
  }
  return <div className="page-content"><div className="welcome-row page-title-row"><div><div className="eyebrow eyebrow-dark">PLATFORM CONTROL</div><h1>Administration</h1><p>Manage your school’s academic catalog and overview.</p></div><Button variant="outline" onClick={() => void load()} disabled={busy}><RefreshCw size={15} /> Refresh</Button></div><div className="admin-stats"><div className="admin-stat"><Users size={17} /><span>TEACHERS</span><strong>{counts.teachers}</strong></div><div className="admin-stat"><Users size={17} /><span>STUDENTS</span><strong>{counts.students}</strong></div><div className="admin-stat"><BookOpen size={17} /><span>CLASSES</span><strong>{counts.classes}</strong></div></div>{error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}<div className="admin-columns"><section className="panel admin-panel"><div className="admin-heading"><div className="panel-mark"><CalendarDays size={18} /></div><div><span className="section-kicker">ACADEMIC STRUCTURE</span><h2>Academic years</h2></div></div><form className="admin-form" onSubmit={createYear}><label>Year name<Input placeholder="2026–2027" {...yearForm.register('name')} /></label>{yearForm.formState.errors.name && <span className="field-error">{yearForm.formState.errors.name.message}</span>}<div className="admin-dates"><label>Starts<Input type="date" {...yearForm.register('starts_on')} /></label><label>Ends<Input type="date" {...yearForm.register('ends_on')} /></label></div>{yearForm.formState.errors.ends_on && <span className="field-error">{yearForm.formState.errors.ends_on.message}</span>}<Button disabled={busy}><Plus size={15} /> Add academic year</Button></form><div className="admin-list">{years.length === 0 ? <div className="admin-empty">No academic years have been added.</div> : years.map(year => <div className="admin-row" key={year.id}><div><strong>{year.name}</strong><span>{year.starts_on} – {year.ends_on}</span></div><button className={year.is_current ? 'current-year' : 'set-current'} disabled={busy} onClick={() => void setCurrentYear(year)}>{year.is_current ? 'Current' : 'Set current'}</button><button className="row-delete" disabled={busy} aria-label={`Delete ${year.name}`} onClick={() => void remove('academic_years', year.id)}><Trash2 size={15} /></button></div>)}</div></section><section className="panel admin-panel"><div className="admin-heading"><div className="panel-mark"><BookOpen size={18} /></div><div><span className="section-kicker">LEARNING CATALOG</span><h2>Subjects</h2></div></div><form className="admin-form" onSubmit={createSubject}><label>Subject name<Input placeholder="Biology" {...subjectForm.register('name')} /></label>{subjectForm.formState.errors.name && <span className="field-error">{subjectForm.formState.errors.name.message}</span>}<label>Subject code <span className="optional-label">OPTIONAL</span><Input placeholder="BIO-10" {...subjectForm.register('code')} /></label><label>Description <span className="optional-label">OPTIONAL</span><Input placeholder="Short description" {...subjectForm.register('description')} /></label><Button disabled={busy}><Plus size={15} /> Add subject</Button></form><div className="admin-list">{subjects.length === 0 ? <div className="admin-empty">No subjects have been added.</div> : subjects.map(subject => <div className="admin-row" key={subject.id}><div><strong>{subject.name}</strong><span>{subject.code || 'No code'}{subject.description ? ` · ${subject.description}` : ''}</span></div><button className="row-delete" disabled={busy} aria-label={`Delete ${subject.name}`} onClick={() => void remove('subjects', subject.id)}><Trash2 size={15} /></button></div>)}</div></section></div><AcademicPeriods /><AdminClassControls /><UserManagement currentUserId={userId} /></div>
}



