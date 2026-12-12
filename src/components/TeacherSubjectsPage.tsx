import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, BookOpen, Pencil, Plus, Trash2, Video } from 'lucide-react'
import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { Link } from 'react-router-dom'
import { Button } from './ui/button'
import { Textarea } from './ui/textarea'

type Subject = { id: string; name: string; code: string | null; description: string | null }
type SubjectClass = { id: string; name: string; subject_id: string | null }

export function TeacherSubjectsPage({ userId }: { userId: string }) {
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [usage, setUsage] = useState<Record<string, number>>({})
  const [classes, setClasses] = useState<SubjectClass[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Subject | null>(null)
  const loadSequence = useRef(0)

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    if (!supabase) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    try {
      const [subjectResult, classResult] = await Promise.all([
        supabase.from('subjects').select('id,name,code,description').eq('teacher_id', userId).order('name'),
        supabase.from('classes').select('id,name,subject_id').eq('teacher_id', userId),
      ])
      if (!isLatest()) return
      const failure = subjectResult.error || classResult.error
      if (failure) setError(failure.message)
      else {
        setError('')
        setSubjects((subjectResult.data ?? []) as Subject[])
        setClasses((classResult.data ?? []) as SubjectClass[])
        setUsage((classResult.data ?? []).reduce((counts, row) => {
          if (row.subject_id) counts[row.subject_id] = (counts[row.subject_id] ?? 0) + 1
          return counts
        }, {} as Record<string, number>))
      }
    } catch (cause) {
      if (isLatest()) setError(cause instanceof Error ? cause.message : 'Could not load your subjects.')
    } finally {
      if (isLatest()) setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void load()
    return () => { loadSequence.current += 1 }
  }, [load])
  useEffect(() => {
    if (!supabase) return
    let refreshTimer: number | undefined
    const refresh = () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => { refreshTimer = undefined; void load() }, 180)
    }
    const channel = supabase.channel(`teacher-subject-library-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subjects', filter: `teacher_id=eq.${userId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'classes', filter: `teacher_id=eq.${userId}` }, refresh)
      .subscribe()
    const onFocus = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
      void supabase?.removeChannel(channel)
    }
  }, [load, userId])
  const clearForm = () => { setEditing(null); setName(''); setCode(''); setDescription('') }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const values = { name: name.trim(), code: code.trim() || null, description: description.trim() || null }
    try {
      const request = editing
        ? supabase.from('subjects').update(values).eq('id', editing).eq('teacher_id', userId)
        : supabase.from('subjects').insert({ ...values, teacher_id: userId })
      const { error: saveError } = await request
      if (saveError) setError(saveError.message)
      else { setNotice(editing ? 'Subject updated.' : 'Subject added.'); clearForm(); await load() }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this subject.')
    } finally { setBusy(false) }
  }
  const edit = (subject: Subject) => { setEditing(subject.id); setName(subject.name); setCode(subject.code ?? ''); setDescription(subject.description ?? '') }
  const remove = async (subject: Subject) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: deleteError } = await supabase.from('subjects').delete().eq('id', subject.id).eq('teacher_id', userId)
      if (deleteError) setError(deleteError.message)
      else { setPendingDelete(null); setNotice('Subject deleted. Existing classes and their records remain.'); await load() }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete this subject.')
    } finally { setBusy(false) }
  }

  return <div className="page-content teacher-subjects-page">
    <div className="welcome-row page-title-row"><div><div className="eyebrow eyebrow-dark">YOUR TEACHING SPACE</div><h1>Subjects</h1><p>Create and manage the subjects you teach. Add subjects before creating classes.</p></div></div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    <section className="panel teacher-subject-form"><div className="admin-heading"><div className="panel-mark"><Plus size={18} /></div><div><span className="section-kicker">SUBJECT LIBRARY</span><h2>{editing ? 'Edit subject' : 'Add a subject'}</h2></div></div>
      <form onSubmit={save} className="teacher-subject-fields"><label>Subject name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Mathematics" /></label><label>Code <span>(optional)</span><input maxLength={30} value={code} onChange={event => setCode(event.target.value)} placeholder="MATH 101" /></label><label className="teacher-subject-description">Description <span>(optional)</span><Textarea maxLength={1000} rows={3} value={description} onChange={event => setDescription(event.target.value)} placeholder="What students will learn in this subject" /></label><div className="teacher-subject-form-actions">{editing && <Button type="button" variant="outline" disabled={busy} onClick={clearForm}>Cancel</Button>}<Button disabled={busy || !name.trim()}>{editing ? <Pencil size={15} /> : <Plus size={15} />}{busy ? 'Saving…' : editing ? 'Save changes' : 'Add subject'}</Button></div></form>
    </section>
    <section className="teacher-subject-list"><div className="teacher-subject-list-heading"><div><span className="section-kicker">MY SUBJECTS</span><h2>Subjects you teach</h2></div><div className="teacher-subject-list-tools">{subjects.length > 0 && <Link to="/classes" className="teacher-subject-next-step">Next: create a class <ArrowRight size={15} /></Link>}<span>{subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}</span></div></div>
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading subjects…</p></div> : subjects.length === 0 ? <div className="empty-state"><div className="empty-icon"><BookOpen size={22} /></div><h2>Your subject list is empty</h2><p>Add your first subject above. You can use it when you create a class.</p></div> : <div className="teacher-subject-grid">{subjects.map(subject => <article className="panel teacher-subject-card" key={subject.id}><div className="teacher-subject-icon"><BookOpen size={19} /></div><div className="teacher-subject-card-copy"><h3>{subject.name}</h3>{subject.code && <span>{subject.code}</span>}{subject.description && <p>{subject.description}</p>}<small>{usage[subject.id] ?? 0} {(usage[subject.id] ?? 0) === 1 ? 'class' : 'classes'}</small>{classes.filter(item => item.subject_id === subject.id).map(item => <Link className="teacher-subject-live-link" to={`/classes/${item.id}?tab=live`} key={item.id}><Video size={15} /><span>{item.name}</span><b>Start live class</b></Link>)}</div><div className="teacher-subject-card-actions"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => edit(subject)}><Pencil size={14} /> Edit</Button><Button type="button" size="sm" variant="ghost" disabled={busy} title="Delete subject" aria-label={`Delete ${subject.name}`} onClick={() => setPendingDelete(subject)}><Trash2 size={14} /></Button></div></article>)}</div>}
    </section>
    {pendingDelete && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setPendingDelete(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-subject-title"><div className="classwork-modal-heading"><div><span className="section-kicker">SUBJECT LIBRARY</span><h2 id="delete-subject-title">Delete this subject?</h2></div><button type="button" className="icon-button" aria-label="Close delete subject confirmation" disabled={busy} onClick={() => setPendingDelete(null)}>×</button></div><p><strong>{pendingDelete.name}</strong> will be removed from {usage[pendingDelete.id] ?? 0} existing {(usage[pendingDelete.id] ?? 0) === 1 ? 'class' : 'classes'}. Those classes, student enrollments, and records will remain.</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setPendingDelete(null)}>Keep subject</Button><Button type="button" disabled={busy} onClick={() => void remove(pendingDelete)}><Trash2 size={14} /> {busy ? 'Deleting…' : 'Delete subject'}</Button></div></section></div>, document.body)}
  </div>
}
