import { useCallback, useEffect, useState } from 'react'
import { CalendarRange, Plus, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'

type Year = { id: string; name: string; starts_on: string; ends_on: string }
type Semester = { id: string; academic_year_id: string; name: string; starts_on: string; ends_on: string }
type Period = { id: string; semester_id: string; name: string; sequence: number; starts_on: string; ends_on: string }
const range = { starts_on: z.string().min(1), ends_on: z.string().min(1) }
const semesterSchema = z.object({ academic_year_id: z.string().min(1, 'Choose an academic year.'), name: z.string().trim().min(2).max(50), ...range }).refine(v => v.ends_on > v.starts_on, { message: 'End date must be after the start date.', path: ['ends_on'] })
const periodSchema = z.object({ semester_id: z.string().min(1, 'Choose a semester.'), name: z.string().trim().min(2).max(50), sequence: z.coerce.number().int().positive(), ...range }).refine(v => v.ends_on > v.starts_on, { message: 'End date must be after the start date.', path: ['ends_on'] })
type SemesterValues = z.infer<typeof semesterSchema>
type PeriodValues = z.input<typeof periodSchema>
type PeriodOutput = z.output<typeof periodSchema>

export function AcademicPeriods() {
  const [years, setYears] = useState<Year[]>([])
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [periods, setPeriods] = useState<Period[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const semesterForm = useForm<SemesterValues>({ resolver: zodResolver(semesterSchema), defaultValues: { academic_year_id: '', name: '', starts_on: '', ends_on: '' } })
  const periodForm = useForm<PeriodValues, unknown, PeriodOutput>({ resolver: zodResolver(periodSchema), defaultValues: { semester_id: '', name: '', sequence: 1, starts_on: '', ends_on: '' } })
  const load = useCallback(async () => {
    if (!supabase) return
    const [yearResult, semesterResult, periodResult] = await Promise.all([
      supabase.from('academic_years').select('id,name,starts_on,ends_on').order('starts_on', { ascending: false }),
      supabase.from('semesters').select('id,academic_year_id,name,starts_on,ends_on').order('starts_on', { ascending: false }),
      supabase.from('grading_periods').select('id,semester_id,name,sequence,starts_on,ends_on').order('sequence'),
    ])
    const failure = yearResult.error || semesterResult.error || periodResult.error
    if (failure) setError(failure.message)
    else { setYears((yearResult.data ?? []) as Year[]); setSemesters((semesterResult.data ?? []) as Semester[]); setPeriods((periodResult.data ?? []) as Period[]) }
  }, [])
  useEffect(() => { void load() }, [load])
  const submitSemester = semesterForm.handleSubmit(async values => {
    if (!supabase) return
    setBusy(true); setError('')
    const { error: insertError } = await supabase.from('semesters').insert(values)
    setBusy(false)
    if (insertError) setError(insertError.message); else { semesterForm.reset(); await load() }
  })
  const submitPeriod = periodForm.handleSubmit(async values => {
    if (!supabase) return
    setBusy(true); setError('')
    const { error: insertError } = await supabase.from('grading_periods').insert(values)
    setBusy(false)
    if (insertError) setError(insertError.message); else { periodForm.reset({ semester_id: values.semester_id, name: '', sequence: values.sequence + 1, starts_on: '', ends_on: '' }); await load() }
  })
  const remove = async (table: 'semesters' | 'grading_periods', id: string) => {
    if (!supabase) return
    setBusy(true); setError('')
    const { error: deleteError } = await supabase.from(table).delete().eq('id', id)
    setBusy(false)
    if (deleteError) setError(deleteError.message); else await load()
  }
  return <section className="panel periods-panel"><div className="admin-heading"><div className="panel-mark"><CalendarRange size={18} /></div><div><span className="section-kicker">TERM PLANNING</span><h2>Semesters & grading periods</h2></div></div>{error && <div className="inline-error" role="alert">{error}</div>}<div className="periods-grid"><div><form className="admin-form" onSubmit={submitSemester}><label>Academic year<select {...semesterForm.register('academic_year_id')}><option value="">Choose a year</option>{years.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</select>{semesterForm.formState.errors.academic_year_id && <span className="field-error">{semesterForm.formState.errors.academic_year_id.message}</span>}</label><label>Semester name<Input placeholder="Semester 1" {...semesterForm.register('name')} /></label>{semesterForm.formState.errors.name && <span className="field-error">{semesterForm.formState.errors.name.message}</span>}<label className="academic-date-field">Starts<Input type="date" {...semesterForm.register('starts_on')} /></label><label className="academic-date-field">Ends<Input type="date" {...semesterForm.register('ends_on')} /></label>{semesterForm.formState.errors.ends_on && <span className="field-error">{semesterForm.formState.errors.ends_on.message}</span>}<Button disabled={busy}><Plus size={14} /> Add semester</Button></form><div className="admin-list">{semesters.map(s => <div className="admin-row" key={s.id}><div><strong>{s.name}</strong><span>{years.find(y => y.id === s.academic_year_id)?.name} · {s.starts_on} – {s.ends_on}</span></div><button className="row-delete" disabled={busy} onClick={() => void remove('semesters', s.id)} aria-label={`Delete ${s.name}`}><Trash2 size={14} /></button></div>)}</div></div><div><form className="admin-form" onSubmit={submitPeriod}><label>Semester<select {...periodForm.register('semester_id')}><option value="">Choose a semester</option>{semesters.map(s => <option key={s.id} value={s.id}>{s.name} · {years.find(y => y.id === s.academic_year_id)?.name}</option>)}</select>{periodForm.formState.errors.semester_id && <span className="field-error">{periodForm.formState.errors.semester_id.message}</span>}</label><label>Period name<Input placeholder="Midterm" {...periodForm.register('name')} /></label>{periodForm.formState.errors.name && <span className="field-error">{periodForm.formState.errors.name.message}</span>}<label>Order number<Input type="number" min="1" {...periodForm.register('sequence')} /></label>{periodForm.formState.errors.sequence && <span className="field-error">{periodForm.formState.errors.sequence.message}</span>}<label className="academic-date-field">Starts<Input type="date" {...periodForm.register('starts_on')} /></label><label className="academic-date-field">Ends<Input type="date" {...periodForm.register('ends_on')} /></label>{periodForm.formState.errors.ends_on && <span className="field-error">{periodForm.formState.errors.ends_on.message}</span>}<Button disabled={busy}><Plus size={14} /> Add grading period</Button></form><div className="admin-list">{periods.map(p => <div className="admin-row" key={p.id}><div><strong>{p.name}</strong><span>{semesters.find(s => s.id === p.semester_id)?.name} · Order {p.sequence}</span></div><button className="row-delete" disabled={busy} onClick={() => void remove('grading_periods', p.id)} aria-label={`Delete ${p.name}`}><Trash2 size={14} /></button></div>)}</div></div></div></section>
}


