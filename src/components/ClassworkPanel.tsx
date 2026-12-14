import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ClipboardList, Clock3, Download, FileText, Link2, Plus, Trash2, Upload, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Tabs } from './ui/tabs'
import { Dialog } from './ui/dialog'
import { AssignmentsPanel } from './AssignmentsPanel'
import { QuizzesPanel } from './QuizzesPanel'
import { LinkPreviewCard, parsePreviewUrl } from './LinkPreviewCard'

type Topic = { id: string; name: string }
type Material = { id: string; class_id: string; topic_id: string | null; uploader_id: string; title: string; description: string; storage_path: string | null; resource_url: string | null; file_name: string | null; mime_type: string | null; size_bytes: number | null; created_at: string }
type Person = { id: string; first_name: string; middle_name: string; last_name: string }
const schema = z.object({ title: z.string().trim().min(1).max(180), description: z.string().max(5000), topic_id: z.string(), source: z.enum(['file','link']), resource_url: z.string() })
type Values = z.infer<typeof schema>
const maxSize = 25 * 1024 * 1024
const allowedTypes = new Set(['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])

export function ClassworkPanel({ classId, userId, topics, canManage }: { classId: string; userId: string; topics: Topic[]; canManage: boolean }) {
  const location = useLocation()
  const notificationParams = new URLSearchParams(location.search)
  const materialFocus = notificationParams.get('focus')
  const materialId = notificationParams.get('material')
  const materialNotificationKey = materialFocus === 'material-published' ? `${materialFocus}:${materialId ?? ''}` : null
  const lastMaterialNotificationKey = useRef(materialNotificationKey)
  const [items, setItems] = useState<Material[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [studentSection, setStudentSection] = useState<'materials' | 'assignments' | 'assessments'>('materials')
  const [materialDialogOpen, setMaterialDialogOpen] = useState(false)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { title: '', description: '', topic_id: '', source: 'link', resource_url: '' } })
  const source = form.watch('source')
  const loadSequence = useRef(0)
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    if (!supabase) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    try {
      const { data, error: queryError } = await supabase.from('class_materials').select('id,class_id,topic_id,uploader_id,title,description,storage_path,resource_url,file_name,mime_type,size_bytes,created_at').eq('class_id', classId).order('created_at', { ascending: false })
      if (!isLatest()) return
      if (queryError) setError(queryError.message)
      else {
        const rows = (data ?? []) as Material[]; setItems(rows)
        const ids = [...new Set(rows.map(row => row.uploader_id))]
        if (ids.length) {
          const result = await supabase.from('profiles').select('id,first_name,middle_name,last_name').in('id', ids)
          if (!isLatest()) return
          if (result.error) setError(`Class materials loaded, but teacher details could not be loaded: ${result.error.message}`)
          else { setPeople((result.data ?? []) as Person[]); setError('') }
        } else setPeople([])
        if (!ids.length) setError('')
      }
    } catch (cause) {
      if (isLatest()) setError(cause instanceof Error ? cause.message : 'Could not load class materials.')
    } finally {
      if (isLatest()) setLoading(false)
    }
  }, [classId])
  useEffect(() => {
    void load()
    if (!supabase) return
    const client = supabase
    const channel = client.channel(`class-materials-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_materials', filter: `class_id=eq.${classId}` }, () => void load())
      .subscribe()
    return () => { loadSequence.current += 1; void client.removeChannel(channel) }
  }, [classId, load])
  useEffect(() => {
    if (materialNotificationKey === lastMaterialNotificationKey.current) return
    lastMaterialNotificationKey.current = materialNotificationKey
    if (materialNotificationKey) void load()
  }, [load, materialNotificationKey])
  useEffect(() => {
    if (materialFocus === 'assignment-published' || materialFocus === 'assignment-submission' || materialFocus === 'assignment-return') setStudentSection('assignments')
    else if (materialFocus === 'quiz-published' || materialFocus === 'quiz-results' || materialFocus === 'assessment-published' || materialFocus === 'quiz-review' || materialFocus === 'quiz-submission' || materialFocus === 'exam-request') setStudentSection('assessments')
    else if (materialFocus === 'material-published') setStudentSection('materials')
  }, [materialFocus, location.search])
  useEffect(() => {
    if (materialFocus !== 'material-published' || !materialId || loading) return
    const frame = window.requestAnimationFrame(() => document.getElementById(`class-material-${materialId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    return () => window.cancelAnimationFrame(frame)
  }, [items, loading, location.search, materialFocus, materialId, studentSection])
  const groups = useMemo(() => topics.map(topic => ({ topic, items: items.filter(item => item.topic_id === topic.id) })).filter(group => group.items.length), [topics, items])
  const ungrouped = items.filter(item => !item.topic_id)
  const personName = (id: string) => { const p = people.find(row => row.id === id); return p ? [p.first_name,p.middle_name,p.last_name].filter(Boolean).join(' ') || 'Teacher' : id === userId ? 'You' : 'Class teacher' }
  const save = form.handleSubmit(async values => {
    if (!supabase) return
    let resourceUrl: string | null = null
    if (values.source === 'file') {
      if (!file) { setError('Choose a file to upload.'); return }
      if (!allowedTypes.has(file.type)) { setError('That file type is not supported. Choose a PDF, image, text file, or Office document.'); return }
      if (file.size <= 0 || file.size > maxSize) { setError('Files must be smaller than 25 MB.'); return }
    } else {
      try { const parsed = new URL(values.resource_url); if (!['http:','https:'].includes(parsed.protocol)) throw new Error() }
      catch { setError('Enter a valid web link beginning with http:// or https://.'); return }
      resourceUrl = values.resource_url.trim()
    }
    setBusy(true); setError(''); setNotice('')
    let storagePath: string | null = null
    try {
      if (values.source === 'file' && file) {
        const safeName = file.name.replace(/[^\w.-]/g, '_').slice(-180)
        storagePath = `${classId}/${crypto.randomUUID()}-${safeName}`
        const { error: uploadError } = await supabase.storage.from('class-materials').upload(storagePath, file, { contentType: file.type, upsert: false })
        if (uploadError) { setError(uploadError.message); return }
      }
      const { error: insertError } = await supabase.from('class_materials').insert({ class_id: classId, topic_id: values.topic_id || null, uploader_id: userId, title: values.title, description: values.description, storage_path: storagePath, resource_url: resourceUrl, file_name: values.source === 'file' ? file?.name ?? null : null, mime_type: values.source === 'file' ? file?.type ?? null : null, size_bytes: values.source === 'file' ? file?.size ?? null : null })
      if (insertError) {
        if (storagePath) { try { await supabase.storage.from('class-materials').remove([storagePath]) } catch { /* Keep the database error visible if file cleanup is unavailable. */ } }
        setError(insertError.message)
        return
      }
      setNotice('Material added to classwork.'); form.reset(); setFile(null); setMaterialDialogOpen(false); await load()
    } catch (cause) {
      if (storagePath) { try { await supabase.storage.from('class-materials').remove([storagePath]) } catch { /* Preserve the upload error if cleanup is unavailable. */ } }
      setError(cause instanceof Error ? cause.message : 'Could not add this class material.')
    } finally { setBusy(false) }
  })
  const remove = async (item: Material) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: rowError } = await supabase.from('class_materials').delete().eq('id', item.id)
      if (rowError) { setError(rowError.message); return }
      let cleanupMessage = ''
      if (item.storage_path) {
        try {
          const { error: storageError } = await supabase.storage.from('class-materials').remove([item.storage_path])
          if (storageError) cleanupMessage = ` The stored file could not be deleted: ${storageError.message}`
        } catch (cause) {
          cleanupMessage = ` The stored file could not be deleted: ${cause instanceof Error ? cause.message : 'storage cleanup failed.'}`
        }
      }
      setNotice(`Material removed.${cleanupMessage}`)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove this material.')
    } finally {
      setBusy(false)
    }
  }
  const openFile = async (item: Material) => {
    if (!supabase || !item.storage_path) return
    try {
      const { data, error: signedError } = await supabase.storage.from('class-materials').createSignedUrl(item.storage_path, 60, { download: item.file_name ?? true })
      if (signedError) setError(signedError.message); else window.location.assign(data.signedUrl)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open this class material.')
    }
  }
  const materialCard = (item: Material) => <article id={`class-material-${item.id}`} className="material-card" key={item.id}><div className="material-icon">{item.storage_path ? <FileText size={18} /> : <Link2 size={18} />}</div><div className="material-copy"><strong>{item.title}</strong><span>{item.file_name ?? (item.resource_url ? parsePreviewUrl(item.resource_url)?.host : 'Web link')} · Added by {personName(item.uploader_id)} · {new Date(item.created_at).toLocaleDateString()}</span>{item.description && <p>{item.description}</p>}{item.resource_url && <LinkPreviewCard url={item.resource_url} compact />}</div><div className="material-card-actions">{item.storage_path ? <Button variant="outline" size="sm" onClick={() => void openFile(item)}><Download size={13} /> Download</Button> : null}{canManage && <button type="button" className="icon-button material-delete" disabled={busy} aria-label={`Delete ${item.title}`} onClick={() => void remove(item)}><Trash2 size={14} /><span>Delete</span></button>}</div></article>
  const materialsContent = <>
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading classwork…</p></div> : items.length === 0 ? <div className="empty-state"><div className="empty-icon"><FileText size={20} /></div><h2>No learning materials yet</h2><p>Materials shared by the teacher will appear here.</p></div> : <div className="materials-list">{groups.map(group => <section className="material-group" key={group.topic.id}><h3>{group.topic.name}</h3>{group.items.map(materialCard)}</section>)}{ungrouped.length > 0 && <section className="material-group"><h3>General materials</h3>{ungrouped.map(materialCard)}</section>}</div>}
  </>

  const classworkSections = [
    { value: 'materials', label: 'Materials', icon: <FileText size={16} /> },
    { value: 'assignments', label: 'Assignments', icon: <ClipboardList size={16} /> },
    { value: 'assessments', label: 'Quizzes & exams', icon: <Clock3 size={16} /> },
  ]

  return <section className={`classwork-panel ${canManage ? '' : 'student-classwork-panel'}`}>
    {canManage ? <>
      <header className="student-classwork-heading teacher-classwork-heading"><span className="section-kicker">TEACHER CLASSWORK</span><h2>Learning activities</h2><p>Manage learning materials, assignments, and assessments in separate work areas.</p></header>
      {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
      <Tabs className="student-classwork-tabs" ariaLabel="Teacher classwork sections" value={studentSection} onValueChange={value => { if (value === 'materials' || value === 'assignments' || value === 'assessments') setStudentSection(value) }} items={classworkSections}>
        {studentSection === 'materials' ? <><div className="teacher-material-toolbar"><span className="classwork-count">{items.length} {items.length === 1 ? 'material' : 'materials'}</span><Button type="button" onClick={() => { setError(''); setNotice(''); form.reset(); setFile(null); setMaterialDialogOpen(true) }}><Plus size={15} /> Add material</Button></div>{materialsContent}</> : studentSection === 'assignments' ? <AssignmentsPanel classId={classId} userId={userId} topics={topics} canManage /> : <QuizzesPanel classId={classId} userId={userId} topics={topics} canManage />}
      </Tabs>
      <Dialog open={materialDialogOpen} onOpenChange={open => { if (!busy) setMaterialDialogOpen(open) }} className="teacher-material-dialog" closeOnBackdrop={!busy} ariaLabelledBy="teacher-material-title">
        <div className="teacher-material-dialog-heading"><div><span className="section-kicker">CLASS MATERIALS</span><h2 id="teacher-material-title">Add a material</h2><p>Share a file or a useful web link with this class.</p></div><button type="button" className="student-join-close" aria-label="Close material dialog" disabled={busy} onClick={() => setMaterialDialogOpen(false)}><X size={19} /></button></div>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <form className="material-form" onSubmit={save}><div className="material-form-grid"><label>Title<Input placeholder="Chapter 1 notes" {...form.register('title')} />{form.formState.errors.title && <span className="field-error">{form.formState.errors.title.message}</span>}</label><label>Topic<select {...form.register('topic_id')}><option value="">No topic</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label><label>Material type<select {...form.register('source')}><option value="file">Upload a file</option><option value="link">Share a link</option></select></label>{source === 'file' ? <label className="material-file-label">Choose file<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx,.ppt,.pptx,.xls,.xlsx" onChange={event => setFile(event.target.files?.[0] ?? null)} />{file && <small>{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</small>}</label> : <label>Web link<Input type="url" placeholder="https://school.edu/resource" {...form.register('resource_url')} /></label>}</div><label className="material-description-label">Description<textarea rows={3} placeholder="Optional context for students" {...form.register('description')} /></label><div className="material-form-actions"><Button type="submit" disabled={busy}><Upload size={14} /> {busy ? 'Adding…' : 'Add to classwork'}</Button><span>Private class storage · Max 25 MB</span></div></form>
      </Dialog>
    </> : <>
      <header className="student-classwork-heading"><span className="section-kicker">CLASSWORK</span><h2>Learning activities</h2><p>Browse class materials, submit assignments, and take quizzes.</p></header>
      {error && <div className="inline-error" role="alert">{error}</div>}
      <Tabs className="student-classwork-tabs" ariaLabel="Classwork sections" value={studentSection} onValueChange={value => { if (value === 'materials' || value === 'assignments' || value === 'assessments') setStudentSection(value) }} items={classworkSections}>
        {studentSection === 'materials' ? materialsContent : studentSection === 'assignments' ? <AssignmentsPanel classId={classId} userId={userId} topics={topics} canManage={false} /> : <QuizzesPanel classId={classId} userId={userId} topics={topics} canManage={false} />}
      </Tabs>
    </>}
  </section>
}
