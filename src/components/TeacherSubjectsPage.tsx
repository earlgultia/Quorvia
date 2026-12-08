import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, BookOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Link } from 'react-router-dom'
import { Button } from './ui/button'

type Subject = { id: string; name: string; code: string | null; description: string | null }

export function TeacherSubjectsPage({ userId }: { userId: string }) {
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [usage, setUsage] = useState<Record<string, number>>({})
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    const [subjectResult, classResult] = await Promise.all([
      supabase.from('subjects').select('id,name,code,description').eq('teacher_id', userId).order('name'),
      supabase.from('classes').select('subject_id').eq('teacher_id', userId),
    ])
    const failure = subjectResult.error || classResult.error
    if (failure) setError(failure.message)
    else {
      setSubjects((subjectResult.data ?? []) as Subject[])
      setUsage((classResult.data ?? []).reduce((counts, row) => {
        if (row.subject_id) counts[row.subject_id] = (counts[row.subject_id] ?? 0) + 1
        return counts
      }, {} as Record<string, number>))
    }
    setLoading(false)
  }, [userId])

  useEffect(() => { void load() }, [load])
  const clearForm = () => { setEditing(null); setName(''); setCode(''); setDescription('') }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const values = { name: name.trim(), code: code.trim() || null, description: description.trim() || null }
    const request = editing
      ? supabase.from('subjects').update(values).eq('id', editing).eq('teacher_id', userId)
      : supabase.from('subjects').insert({ ...values, teacher_id: userId })
    const { error: saveError } = await request
    setBusy(false)
    if (saveError) setError(saveError.message)
    else { setNotice(editing ? 'Subject updated.' : 'Subject added.'); clearForm(); await load() }
  }
  const edit = (subject: Subject) => { setEditing(subject.id); setName(subject.name); setCode(subject.code ?? ''); setDescription(subject.description ?? '') }
  const remove = async (subject: Subject) => {
    if (!supabase || !window.confirm(`Delete ${subject.name}? It will be removed from ${usage[subject.id] ?? 0} existing ${(usage[subject.id] ?? 0) === 1 ? 'class' : 'classes'}, but those classes and their records will remain.`)) return
    setBusy(true); setError(''); setNotice('')
    const { error: deleteError } = await supabase.from('subjects').delete().eq('id', subject.id).eq('teacher_id', userId)
    setBusy(false)
    if (deleteError) setError(deleteError.message)
    else { setNotice('Subject deleted.'); await load() }
  }

  return <div className="page-content teacher-subjects-page">
    <div className="welcome-row page-title-row"><div><div className="eyebrow eyebrow-dark">YOUR TEACHING SPACE</div><h1>Subjects</h1><p>Create and manage the subjects you teach. Add subjects before creating classes.</p></div></div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    <section className="panel teacher-subject-form"><div className="admin-heading"><div className="panel-mark"><Plus size={18} /></div><div><span className="section-kicker">SUBJECT LIBRARY</span><h2>{editing ? 'Edit subject' : 'Add a subject'}</h2></div></div>
      <form onSubmit={save} className="teacher-subject-fields"><label>Subject name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Mathematics" /></label><label>Code <span>(optional)</span><input maxLength={30} value={code} onChange={event => setCode(event.target.value)} placeholder="MATH 101" /></label><label className="teacher-subject-description">Description <span>(optional)</span><textarea maxLength={1000} rows={3} value={description} onChange={event => setDescription(event.target.value)} placeholder="What students will learn in this subject" /></label><div className="teacher-subject-form-actions">{editing && <Button type="button" variant="outline" disabled={busy} onClick={clearForm}>Cancel</Button>}<Button disabled={busy || !name.trim()}>{editing ? <Pencil size={15} /> : <Plus size={15} />}{busy ? 'Saving…' : editing ? 'Save changes' : 'Add subject'}</Button></div></form>
    </section>
    <section className="teacher-subject-list"><div className="teacher-subject-list-heading"><div><span className="section-kicker">MY SUBJECTS</span><h2>Subjects you teach</h2></div><div className="teacher-subject-list-tools">{subjects.length > 0 && <Link to="/classes" className="teacher-subject-next-step">Next: create a class <ArrowRight size={15} /></Link>}<span>{subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}</span></div></div>
      {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading subjects…</p></div> : subjects.length === 0 ? <div className="empty-state"><div className="empty-icon"><BookOpen size={22} /></div><h2>Your subject list is empty</h2><p>Add your first subject above. You can use it when you create a class.</p></div> : <div className="teacher-subject-grid">{subjects.map(subject => <article className="panel teacher-subject-card" key={subject.id}><div className="teacher-subject-icon"><BookOpen size={19} /></div><div className="teacher-subject-card-copy"><h3>{subject.name}</h3>{subject.code && <span>{subject.code}</span>}{subject.description && <p>{subject.description}</p>}<small>{usage[subject.id] ?? 0} {(usage[subject.id] ?? 0) === 1 ? 'class' : 'classes'}</small></div><div className="teacher-subject-card-actions"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => edit(subject)}><Pencil size={14} /> Edit</Button><Button type="button" size="sm" variant="ghost" disabled={busy} title="Delete subject" aria-label={`Delete ${subject.name}`} onClick={() => void remove(subject)}><Trash2 size={14} /></Button></div></article>)}</div>}
    </section>
  </div>
}
