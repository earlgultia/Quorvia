import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, BookOpen, Pencil, Plus, RefreshCw, Search, Trash2, Video, X } from 'lucide-react'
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
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Subject | null>(null)
  const [search, setSearch] = useState('')
  const loadSequence = useRef(0)

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    setRefreshing(true)
    if (!supabase) { setLoading(false); setRefreshing(false); setLoadFailed(true); setError('Quorvia is not connected to the school workspace.'); return }
    try {
      const [subjectResult, classResult] = await Promise.all([
        supabase.from('subjects').select('id,name,code,description').eq('teacher_id', userId).order('name'),
        supabase.from('classes').select('id,name,subject_id').eq('teacher_id', userId),
      ])
      if (!isLatest()) return
      const failure = subjectResult.error || classResult.error
      if (failure) { setLoadFailed(true); setError(failure.code === '42501'
        ? 'Your teacher access changed. Sign in again, then reload your subjects.'
        : 'Could not load your subjects and classes. Check your connection and try again.') }
      else {
        setLoadFailed(false)
        setError('')
        setSubjects((subjectResult.data ?? []) as Subject[])
        setClasses((classResult.data ?? []) as SubjectClass[])
        setUsage((classResult.data ?? []).reduce((counts, row) => {
          if (row.subject_id) counts[row.subject_id] = (counts[row.subject_id] ?? 0) + 1
          return counts
        }, {} as Record<string, number>))
      }
    } catch {
      if (isLatest()) { setLoadFailed(true); setError('Could not load your subjects. Check your connection and try again.') }
    } finally {
      if (isLatest()) { setLoading(false); setRefreshing(false) }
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
  const clearForm = () => { setEditing(null); setName(''); setCode(''); setDescription(''); setFormOpen(false) }
  useEffect(() => {
    if (!formOpen && !pendingDelete) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || busy) return
      if (pendingDelete) setPendingDelete(null)
      else clearForm()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [formOpen, pendingDelete, busy])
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
      if (saveError) {
        const databaseMessage = `${saveError.message} ${saveError.details ?? ''}`
        if (saveError.code === '23505' && databaseMessage.includes('subjects_teacher_name_unique')) setError('You already have a subject with this name. Subject names must be unique in your list.')
        else if (saveError.code === '23505' && databaseMessage.includes('subjects_teacher_code_unique')) setError('This subject code is already in use. Choose a different code or leave it blank.')
        else if (saveError.code === '42501') setError('Your teacher access changed. Sign in again, then retry saving this subject.')
        else setError('This subject could not be saved. Check your connection and try again.')
      }
      else { setNotice(editing ? 'Subject updated.' : 'Subject added.'); clearForm(); await load() }
    } catch {
      setError('This subject could not be saved. Your entries are still here; check your connection and try again.')
    } finally { setBusy(false) }
  }
  const edit = (subject: Subject) => { setError(''); setEditing(subject.id); setName(subject.name); setCode(subject.code ?? ''); setDescription(subject.description ?? ''); setFormOpen(true) }
  const remove = async (subject: Subject) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: deleteError } = await supabase.from('subjects').delete().eq('id', subject.id).eq('teacher_id', userId)
      if (deleteError) setError(deleteError.code === '42501'
        ? 'Only you can delete subjects in your own subject list.'
        : 'This subject could not be deleted. Refresh the list and try again.')
      else { setPendingDelete(null); setNotice('Subject deleted. Existing classes and their records remain.'); await load() }
    } catch {
      setError('This subject could not be deleted. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const filteredSubjects = subjects.filter(subject =>
    `${subject.name} ${subject.code ?? ''} ${subject.description ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()),
  )

  return <div className="page-content teacher-subjects-page">
    <div className="welcome-row page-title-row"><div><div className="eyebrow eyebrow-dark">YOUR TEACHING SPACE</div><h1>Subjects</h1><p>Create and manage the subjects you teach. Add subjects before creating classes.</p></div><Button type="button" onClick={() => { clearForm(); setError(''); setFormOpen(true) }}><Plus size={15} /> Add a subject</Button></div>
    {error && <div className="classroom-load-error" role="alert"><span>{error}</span>{loadFailed && <Button type="button" variant="outline" size="sm" disabled={refreshing} onClick={() => void load()}><RefreshCw size={14} />{refreshing ? 'Refreshing…' : 'Try again'}</Button>}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {formOpen && createPortal(<div className="classwork-modal-backdrop teacher-subject-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) clearForm() }}><section className="classwork-modal teacher-subject-modal" role="dialog" aria-modal="true" aria-labelledby="teacher-subject-modal-title"><div className="classwork-modal-heading"><div><span className="section-kicker">SUBJECT LIBRARY</span><h2 id="teacher-subject-modal-title">{editing ? 'Edit subject' : 'Add a subject'}</h2></div><button type="button" className="icon-button" aria-label="Close subject form" disabled={busy} onClick={clearForm}><X size={18} /></button></div><p className="teacher-subject-modal-intro">{editing ? 'Update the subject details for your teaching list.' : 'Add a subject to organize your classes and classwork.'}</p>{error && <div className="inline-error" role="alert">{error}</div>}<form onSubmit={save} className="teacher-subject-fields"><label>Subject name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Mathematics" /></label><label>Code <span>(optional)</span><input maxLength={30} value={code} onChange={event => setCode(event.target.value)} placeholder="MATH 101" /></label><label className="teacher-subject-description">Description <span>(optional)</span><Textarea maxLength={1000} rows={3} value={description} onChange={event => setDescription(event.target.value)} placeholder="What students will learn in this subject" /></label><div className="teacher-subject-form-actions"><Button type="button" variant="outline" disabled={busy} onClick={clearForm}>Cancel</Button><Button disabled={busy || !name.trim()}>{busy ? 'Saving…' : editing ? <><Pencil size={15} /> Save changes</> : <><Plus size={15} /> Add subject</>}</Button></div></form></section></div>, document.body)}
    <section className="teacher-subject-list">{subjects.length > 0 && <label className="teacher-subject-search"><Search size={15} /><input type="search" aria-label="Search subjects" placeholder="Search name, code, or description" value={search} onChange={event => setSearch(event.target.value)} />{search.trim() && <button type="button" onClick={() => setSearch('')}>Clear</button>}</label>}<div className="teacher-subject-list-heading"><div><span className="section-kicker">MY SUBJECTS</span><h2>Subjects you teach</h2></div><div className="teacher-subject-list-tools">{subjects.length > 0 && <Link to="/classes" className="teacher-subject-next-step">Next: create a class <ArrowRight size={15} /></Link>}<span>{search.trim() ? `${filteredSubjects.length} of ${subjects.length} subjects` : `${subjects.length} ${subjects.length === 1 ? 'subject' : 'subjects'}`}</span></div></div>
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading subjects…</p></div> : subjects.length === 0 ? <div className="empty-state"><div className="empty-icon"><BookOpen size={22} /></div><h2>Your subject list is empty</h2><p>Add a subject to start organizing your classes and learning activities.</p></div> : filteredSubjects.length === 0 ? <div className="empty-state"><div className="empty-icon"><Search size={20} /></div><h2>No matching subjects</h2><p>Try another subject name, code, or description.</p><Button type="button" size="sm" variant="outline" onClick={() => setSearch('')}>Clear search</Button></div> : <div className="teacher-subject-grid">{filteredSubjects.map(subject => <article className="panel teacher-subject-card" key={subject.id}><div className="teacher-subject-icon"><BookOpen size={19} /></div><div className="teacher-subject-card-copy"><h3>{subject.name}</h3>{subject.code && <span>{subject.code}</span>}{subject.description && <p>{subject.description}</p>}<small>{usage[subject.id] ?? 0} {(usage[subject.id] ?? 0) === 1 ? 'class' : 'classes'}</small>{classes.filter(item => item.subject_id === subject.id).map(item => <Link className="teacher-subject-live-link" to={`/classes/${item.id}?tab=live`} key={item.id}><Video size={15} /><span>{item.name}</span><b>Start live class</b></Link>)}</div><div className="teacher-subject-card-actions"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => edit(subject)}><Pencil size={14} /> Edit</Button><Button type="button" size="sm" variant="ghost" disabled={busy} title="Delete subject" onClick={() => setPendingDelete(subject)}><Trash2 size={14} /> Delete</Button></div></article>)}</div>}
    </section>
    {pendingDelete && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setPendingDelete(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-subject-title"><div className="classwork-modal-heading"><div><span className="section-kicker">SUBJECT LIBRARY</span><h2 id="delete-subject-title">Delete this subject?</h2></div><button type="button" className="icon-button" aria-label="Close delete subject confirmation" disabled={busy} onClick={() => setPendingDelete(null)}>×</button></div><p><strong>{pendingDelete.name}</strong> will be removed from {usage[pendingDelete.id] ?? 0} existing {(usage[pendingDelete.id] ?? 0) === 1 ? 'class' : 'classes'}. Those classes, student enrollments, and records will remain.</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setPendingDelete(null)}>Keep subject</Button><Button type="button" disabled={busy} onClick={() => void remove(pendingDelete)}><Trash2 size={14} /> {busy ? 'Deleting…' : 'Delete subject'}</Button></div></section></div>, document.body)}
  </div>
}
