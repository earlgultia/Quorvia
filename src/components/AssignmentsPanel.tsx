import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { Archive, ClipboardList, Download, FileUp, Pencil, RotateCcw, Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'

type Topic = { id: string; name: string }
type Assignment = { id: string; class_id: string; topic_id: string | null; grading_period_id: string | null; author_id: string; title: string; instructions: string; description: string; max_points: number; assigned_at: string; due_at: string; submission_type: 'text_response' | 'file_upload' | 'link_submission' | 'any'; late_policy: 'allow_late' | 'mark_late' | 'reject_late'; allow_resubmission: boolean; published_at: string; archived_at: string | null }
type Submission = { id: string; assignment_id: string; student_id: string; response_text: string | null; response_url: string | null; storage_path: string | null; file_name: string | null; mime_type: string | null; size_bytes: number | null; status: 'submitted' | 'returned'; score: number | null; feedback: string | null; is_late: boolean; submitted_at: string; returned_at: string | null }
type Person = { id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null }

const allowedTypes = new Set(['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
const maxSize = 25 * 1024 * 1024
const fields = 'id,class_id,topic_id,grading_period_id,author_id,title,instructions,description,max_points,assigned_at,due_at,submission_type,late_policy,allow_resubmission,published_at,archived_at'
const submissionFields = 'id,assignment_id,student_id,response_text,response_url,storage_path,file_name,mime_type,size_bytes,status,score,feedback,is_late,submitted_at,returned_at'
const toLocalInput = (date: Date) => { const offset = date.getTimezoneOffset(); return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16) }

export function AssignmentsPanel({ classId, userId, topics, canManage }: { classId: string; userId: string; topics: Topic[]; canManage: boolean }) {
  const location = useLocation()
  const notificationFocus = new URLSearchParams(location.search).get('focus')
  const notificationSubmission = new URLSearchParams(location.search).get('submission')
  const notificationAssignment = new URLSearchParams(location.search).get('assignment')
  const notificationTarget = notificationFocus === 'assignment-published' ? notificationAssignment : notificationSubmission
  const notificationKey = notificationFocus === 'assignment-submission' || notificationFocus === 'assignment-return' || notificationFocus === 'assignment-published'
    ? `${notificationFocus}:${notificationTarget ?? ''}` : null
  const lastNotificationKey = useRef(notificationKey)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [roster, setRoster] = useState<Person[]>([])
  const [selected, setSelected] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null)
  const [assignmentModalOpen, setAssignmentModalOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const assignmentFormRef = useRef<HTMLFormElement | null>(null)
  const selectedAssignment = assignments.find(item => item.id === selected) ?? null

  useEffect(() => {
    const openAction = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== 'assignment') return
      assignmentFormRef.current?.reset()
      setEditingAssignmentId(null)
      setError('')
      setNotice('')
      setAssignmentModalOpen(true)
    }
    window.addEventListener('quorvia:classwork-action', openAction)
    return () => window.removeEventListener('quorvia:classwork-action', openAction)
  }, [])

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    const now = new Date().toISOString()
    const query = supabase.from('assignments').select(fields).eq('class_id', classId)
    const { data, error: queryError } = canManage
      ? await (showArchived ? query.not('archived_at', 'is', null) : query.is('archived_at', null)).order('due_at', { ascending: true })
      : await query.lte('published_at', now).order('due_at', { ascending: true })
    if (queryError) { setError(queryError.message); setLoading(false); return }
    const rows = (data ?? []) as Assignment[]
    const ids = rows.map(row => row.id)
    let results: Submission[] = []
    if (ids.length) {
      const { data: submissionRows, error: submissionError } = await supabase.from('assignment_submissions').select(submissionFields).in('assignment_id', ids).order('submitted_at', { ascending: false })
      if (submissionError) setError(submissionError.message)
      results = (submissionRows ?? []) as Submission[]
    }
    const visibleRows = canManage ? rows : rows.filter(row => !row.archived_at || results.some(submission => submission.assignment_id === row.id))
    setAssignments(visibleRows)
    if (!visibleRows.some(row => row.id === selected)) setSelected(visibleRows[0]?.id ?? '')
    setSubmissions(results)
    if (canManage) {
      const { data: enrollmentRows, error: enrollmentError } = await supabase.from('class_enrollments').select('student_id').eq('class_id', classId).eq('status', 'enrolled')
      if (enrollmentError) setError(enrollmentError.message)
      const enrolledIds = (enrollmentRows ?? []).map(row => row.student_id)
      const studentIds = [...new Set([...enrolledIds, ...results.map(row => row.student_id)])]
      if (studentIds.length) {
        const { data: profileRows, error: profileError } = await supabase.from('profiles').select('id,first_name,middle_name,last_name,student_number').in('id', studentIds)
        if (profileError) setError(profileError.message)
        const profiles = (profileRows ?? []) as Person[]
        setPeople(profiles)
        setRoster(profiles.filter(person => enrolledIds.includes(person.id)))
      } else { setPeople([]); setRoster([]) }
    } else { setPeople([]); setRoster([]) }
    setLoading(false)
  }, [canManage, classId, selected, showArchived])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!canManage || !supabase) return
    const client = supabase
    let refreshTimer: number | undefined
    const channel = client.channel(`assignment-grading-updates-${classId}-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${userId}` }, payload => {
        const eventKey = (payload.new as { event_key?: string }).event_key ?? ''
        if (!eventKey.startsWith('assignment-submission:')) return
        window.clearTimeout(refreshTimer)
        refreshTimer = window.setTimeout(() => { void load() }, 180)
      })
      .subscribe()
    return () => { window.clearTimeout(refreshTimer); void client.removeChannel(channel) }
  }, [canManage, classId, load, userId])
  useEffect(() => {
    if (notificationKey === lastNotificationKey.current) return
    lastNotificationKey.current = notificationKey
    if (notificationKey) void load()
  }, [load, notificationKey])
  useEffect(() => {
    const focus = notificationFocus
    if (loading || (focus !== 'assignment-submission' && focus !== 'assignment-return' && focus !== 'assignment-published')) return
    const submissionId = focus === 'assignment-published' ? null : notificationSubmission
    const assignmentId = focus === 'assignment-published' ? notificationAssignment : null
    const targetSubmission = submissionId ? submissions.find(item => item.id === submissionId) : null
    if (assignmentId && assignments.some(item => item.id === assignmentId) && selected !== assignmentId) {
      setSelected(assignmentId)
      return
    }
    if (submissionId && !targetSubmission && !showArchived) {
      setShowArchived(true)
      return
    }
    if (targetSubmission && selected !== targetSubmission.assignment_id) {
      setSelected(targetSubmission.assignment_id)
      return
    }
    const targetId = targetSubmission ? `assignment-submission-${targetSubmission.id}` : 'assignments-panel'
    const frame = window.requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return () => window.cancelAnimationFrame(frame)
  }, [assignments, loading, notificationAssignment, notificationFocus, notificationSubmission, location.search, selected, showArchived, submissions])
  const selectedSubmissions = useMemo(() => submissions.filter(row => row.assignment_id === selected), [submissions, selected])
  const missingStudents = useMemo(() => roster.filter(person => !selectedSubmissions.some(submission => submission.student_id === person.id)), [roster, selectedSubmissions])
  const submittedRosterCount = roster.length - missingStudents.length
  const pendingGrades = selectedSubmissions.filter(submission => submission.status === 'submitted').length

  const createAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const title = String(form.get('title') ?? '').trim()
    const assignedDate = new Date(String(form.get('assigned_at') ?? ''))
    const dueDate = new Date(String(form.get('due_at') ?? ''))
    const maximum = Number(form.get('max_points'))
    if (!title || !Number.isFinite(maximum) || maximum <= 0 || !Number.isFinite(assignedDate.getTime()) || !Number.isFinite(dueDate.getTime()) || dueDate <= assignedDate) { setError('Add a title, a valid point value, and a due date after the assigned date.'); return }
    const values = { topic_id: String(form.get('topic_id') ?? '') || null, grading_period_id: null, title, instructions: String(form.get('instructions') ?? ''), description: String(form.get('description') ?? ''), max_points: maximum, assigned_at: assignedDate.toISOString(), due_at: dueDate.toISOString(), submission_type: String(form.get('submission_type')) as Assignment['submission_type'], late_policy: String(form.get('late_policy')) as Assignment['late_policy'], allow_resubmission: form.get('allow_resubmission') === 'on' }
    setBusy(true); setError(''); setNotice('')
    const saveResult = editingAssignmentId
      ? await supabase.from('assignments').update(values).eq('id', editingAssignmentId).eq('class_id', classId)
      : await supabase.from('assignments').insert({ class_id: classId, author_id: userId, ...values, published_at: new Date().toISOString() })
    setBusy(false)
    if (saveResult.error) setError(saveResult.error.message)
    else { const wasEditing = Boolean(editingAssignmentId); formElement.reset(); setEditingAssignmentId(null); setNotice(wasEditing ? 'Assignment updated.' : 'Assignment published.'); setAssignmentModalOpen(false); await load() }
  }

  const cancelAssignmentEdit = () => {
    assignmentFormRef.current?.reset()
    setEditingAssignmentId(null)
    setAssignmentModalOpen(false)
    setError('')
    setNotice('Assignment editing canceled.')
  }

  const startAssignmentEdit = (assignment: Assignment) => {
    if (submissions.some(submission => submission.assignment_id === assignment.id)) {
      setError('This assignment already has student submissions, so its published details are locked to protect grading history.')
      return
    }
    const form = assignmentFormRef.current
    if (!form) return
    const values: Record<string, string | boolean> = {
      title: assignment.title,
      topic_id: assignment.topic_id ?? '',
      submission_type: assignment.submission_type,
      max_points: String(assignment.max_points),
      assigned_at: toLocalInput(new Date(assignment.assigned_at)),
      due_at: toLocalInput(new Date(assignment.due_at)),
      late_policy: assignment.late_policy,
      allow_resubmission: assignment.allow_resubmission,
      instructions: assignment.instructions,
      description: assignment.description,
    }
    for (const [name, value] of Object.entries(values)) {
      const control = form.elements.namedItem(name)
      if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = Boolean(value)
      else if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) control.value = String(value)
    }
    setError('')
    setNotice('Editing this assignment. Its changes will be visible to enrolled students after saving.')
    setEditingAssignmentId(assignment.id)
    setAssignmentModalOpen(true)
  }

  const submitWork = async (event: FormEvent<HTMLFormElement>, assignment: Assignment) => {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const text = String(form.get('response_text') ?? '').trim() || null
    const url = String(form.get('response_url') ?? '').trim() || null
    const file = form.get('submission_file') as File | null
    const existing = submissions.find(row => row.assignment_id === assignment.id && row.student_id === userId)
    if (existing && !assignment.allow_resubmission) { setError('You have already submitted this assignment.'); return }
    if (assignment.submission_type === 'text_response' && !text) { setError('Enter your response before submitting.'); return }
    if (assignment.submission_type === 'link_submission' && !url) { setError('Add a link before submitting.'); return }
    if (assignment.submission_type === 'file_upload' && (!file || file.size === 0)) { setError('Choose a file before submitting.'); return }
    if (file && file.size > 0 && (!allowedTypes.has(file.type) || file.size > maxSize)) { setError('Choose a supported PDF, image, text, or Office file under 25 MB.'); return }
    if (url) { try { const parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error() } catch { setError('Enter a valid web link beginning with http:// or https://.'); return } }
    setBusy(true); setError(''); setNotice('')
    let path: string | null = null
    if (file && file.size > 0) {
      const safeName = file.name.replace(/[^\w.-]/g, '_').slice(-180)
      path = `${classId}/${assignment.id}/${userId}/${crypto.randomUUID()}-${safeName}`
      const { error: uploadError } = await supabase.storage.from('assignment-submissions').upload(path, file, { contentType: file.type, upsert: false })
      if (uploadError) { setBusy(false); setError(uploadError.message); return }
    }
    const { error: submitError } = await supabase.rpc('submit_assignment_work', { target_assignment: assignment.id, entered_text: text, entered_url: url, uploaded_path: path, uploaded_name: path ? file?.name ?? null : null, uploaded_mime: path ? file?.type ?? null : null, uploaded_size: path ? file?.size ?? null : null })
    if (submitError && path) await supabase.storage.from('assignment-submissions').remove([path])
    if (!submitError && existing?.storage_path && existing.storage_path !== path) await supabase.storage.from('assignment-submissions').remove([existing.storage_path])
    setBusy(false)
    if (submitError) setError(submitError.message)
    else { setNotice('Your work was submitted.'); await load() }
  }

  const returnGrade = async (event: FormEvent<HTMLFormElement>, submission: Submission, assignment: Assignment) => {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const score = Number(form.get('score'))
    if (!Number.isFinite(score) || score < 0 || score > assignment.max_points) { setError(`Score must be between 0 and ${assignment.max_points}.`); return }
    setBusy(true); setError(''); setNotice('')
    const { error: gradeError } = await supabase.rpc('return_assignment_grade', { target_submission: submission.id, awarded_score: score, teacher_feedback: String(form.get('feedback') ?? '') })
    setBusy(false)
    if (gradeError) setError(gradeError.message)
    else { setNotice('Grade returned to student.'); await load() }
  }

  const toggleArchive = async (assignment: Assignment) => {
    if (!supabase) return
    const closing = assignment.archived_at === null
    const message = closing
      ? `Close “${assignment.title}” to new student submissions? Existing submissions and grades will be kept.`
      : `Reopen “${assignment.title}” for students? Its original due date and late-work rules will still apply.`
    if (!window.confirm(message)) return
    setBusy(true); setError(''); setNotice('')
    const { error: updateError } = await supabase.from('assignments').update({ archived_at: closing ? new Date().toISOString() : null }).eq('id', assignment.id).eq('class_id', classId)
    setBusy(false)
    if (updateError) setError(updateError.message)
    else {
      setNotice(closing ? 'Assignment closed. Existing submissions and grades are preserved.' : 'Assignment reopened for students.')
      setShowArchived(closing)
    }
  }

  const downloadSubmission = async (submission: Submission) => {
    if (!supabase || !submission.storage_path) return
    const { data, error: downloadError } = await supabase.storage.from('assignment-submissions').createSignedUrl(submission.storage_path, 60, { download: submission.file_name ?? true })
    if (downloadError) setError(downloadError.message)
    else window.location.assign(data.signedUrl)
  }
  const personName = (id: string) => { const person = people.find(row => row.id === id); return person ? [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ') : 'Student' }
  const studentSubmission = selectedSubmissions.find(row => row.student_id === userId)
  const exportAssignmentRoster = (assignment: Assignment) => {
    const safeCell = (value: unknown) => {
      let text = String(value ?? '')
      if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const assignmentSubmissions = submissions.filter(row => row.assignment_id === assignment.id)
    const rosterIds = new Set(roster.map(person => person.id))
    const studentIds = [...roster.map(person => person.id), ...assignmentSubmissions.filter(row => !rosterIds.has(row.student_id)).map(row => row.student_id)]
    const rows = [
      ['Student ID', 'Student name', 'Status', 'Submitted at', 'Late', 'Score', 'Maximum points', 'Feedback'],
      ...studentIds.map(studentId => {
        const student = people.find(person => person.id === studentId)
        const submission = assignmentSubmissions.find(row => row.student_id === studentId)
        return [student?.student_number ?? '', personName(studentId), submission ? submission.status === 'returned' ? 'Returned' : 'Needs grading' : 'Missing', submission?.submitted_at ? new Date(submission.submitted_at).toLocaleString() : '', submission?.is_late ? 'Yes' : 'No', submission?.score ?? '', assignment.max_points, submission?.feedback ?? '']
      }),
    ]
    const csv = `\uFEFF${rows.map(row => row.map(safeCell).join(',')).join('\r\n')}`
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${assignment.title.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'assignment'}-submissions.csv`
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section id="assignments-panel" className="assignments-panel">
    <div className="classwork-header"><div><div className="eyebrow eyebrow-dark">ASSIGNMENTS</div><h2>Assignments</h2><p>{canManage ? 'Publish work, review submissions, and return grades.' : 'View class assignments and submit your work here.'}</p></div>{canManage ? <div className="assignment-archive-toolbar"><Button type="button" size="sm" onClick={() => { assignmentFormRef.current?.reset(); setEditingAssignmentId(null); setError(''); setNotice(''); setAssignmentModalOpen(true) }}><Send size={14} /> Create assignment</Button><Button type="button" variant="outline" size="sm" onClick={() => { assignmentFormRef.current?.reset(); setEditingAssignmentId(null); setShowArchived(value => !value) }}>{showArchived ? 'Active assignments' : 'Archived assignments'}</Button><span className="classwork-count">{assignments.length} {assignments.length === 1 ? 'assignment' : 'assignments'}</span></div> : <div className="classwork-count">{assignments.length} {assignments.length === 1 ? 'assignment' : 'assignments'}</div>}</div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}

    {canManage && createPortal(<div className={`classwork-modal-backdrop ${assignmentModalOpen ? '' : 'is-closed'}`} onMouseDown={event => { if (event.target === event.currentTarget && !busy) setAssignmentModalOpen(false) }}><section className="classwork-modal" role="dialog" aria-modal="true" aria-labelledby="assignment-modal-title"><div className="classwork-modal-heading"><div><span className="section-kicker">TEACHER TOOLS</span><h2 id="assignment-modal-title">{editingAssignmentId ? 'Edit assignment' : 'Create an assignment'}</h2></div><button type="button" className="icon-button" aria-label="Close assignment form" disabled={busy} onClick={() => setAssignmentModalOpen(false)}>×</button></div><form ref={assignmentFormRef} className="panel material-form assignment-create-form" onSubmit={createAssignment}><div className="admin-heading"><div className="panel-mark"><ClipboardList size={17} /></div><div><span className="section-kicker">TEACHER TOOLS</span><h2>{editingAssignmentId ? 'Edit assignment' : 'Create an assignment'}</h2></div></div><div className="material-form-grid">
      <label>Title<input name="title" maxLength={180} required placeholder="Reading response" /></label>
      <label>Topic<select name="topic_id" defaultValue=""><option value="">No topic</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
      <label>Submission type<select name="submission_type" defaultValue="text_response"><option value="text_response">Text response</option><option value="file_upload">File upload</option><option value="link_submission">Web link</option><option value="any">Text, link, or file</option></select></label>
      <label>Maximum points<input name="max_points" type="number" min="0.01" max="999999.99" step="0.01" defaultValue="100" required /></label>
      <label>Available from<input name="assigned_at" type="datetime-local" defaultValue={toLocalInput(new Date())} required /></label>
      <label>Due date<input name="due_at" type="datetime-local" defaultValue={toLocalInput(new Date(Date.now() + 7 * 86400000))} required /></label>
      <label>Late work<select name="late_policy" defaultValue="mark_late"><option value="mark_late">Accept and mark late</option><option value="allow_late">Accept without a late mark</option><option value="reject_late">Do not accept late work</option></select></label>
      <label className="assignment-checkbox"><input name="allow_resubmission" type="checkbox" /> Allow students to resubmit</label>
    </div><label className="material-description-label">Instructions<textarea name="instructions" rows={3} maxLength={20000} placeholder="What should students do?" /></label><label className="material-description-label">Description (optional)<textarea name="description" rows={2} maxLength={5000} placeholder="Extra context" /></label><div className="material-form-actions"><Button disabled={busy}><Send size={14} /> {busy ? 'Saving…' : editingAssignmentId ? 'Save changes' : 'Publish assignment'}</Button>{editingAssignmentId && <Button type="button" variant="outline" disabled={busy} onClick={cancelAssignmentEdit}>Cancel</Button>}<span>Student file uploads are private · Max 25 MB</span></div></form></section></div>, document.body)}
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading assignments…</p></div> : assignments.length === 0 ? <div className="empty-state"><div className="empty-icon"><ClipboardList size={20} /></div><h2>No assignments yet</h2><p>{canManage ? 'Create an assignment above to get started.' : 'Your teacher has not published an assignment yet.'}</p></div> : <div className="assignment-layout"><nav className="assignment-list" aria-label="Assignments">{assignments.map(assignment => { const assignmentSubmissions = submissions.filter(row => row.assignment_id === assignment.id); const count = assignmentSubmissions.length; const enrolledCount = roster.filter(person => assignmentSubmissions.some(row => row.student_id === person.id)).length; const pending = assignmentSubmissions.filter(row => row.status === 'submitted').length; return <button key={assignment.id} className={`assignment-list-item ${selected === assignment.id ? 'active' : ''}`} onClick={() => { if (editingAssignmentId) { assignmentFormRef.current?.reset(); setEditingAssignmentId(null) }; setSelected(assignment.id); setError(''); setNotice('') }}><strong>{assignment.title}</strong><span>Due {new Date(assignment.due_at).toLocaleString()}</span><small>{canManage ? roster.length ? `${enrolledCount}/${roster.length} submitted · ${pending} to grade` : `${count} submissions` : `${assignment.max_points} points`}</small></button> })}</nav>
      {selectedAssignment && <article className="assignment-detail"><div className="assignment-detail-heading"><div><span className="section-kicker">{topics.find(topic => topic.id === selectedAssignment.topic_id)?.name ?? 'CLASS ASSIGNMENT'}</span><h3>{selectedAssignment.title}</h3></div><span className="classwork-count">{selectedAssignment.max_points} points</span></div>{canManage && <div className="assignment-detail-actions">{!selectedAssignment.archived_at && selectedSubmissions.length === 0 && <Button type="button" size="sm" variant="outline" onClick={() => startAssignmentEdit(selectedAssignment)}><Pencil size={14} /> Edit assignment</Button>}<Button type="button" size="sm" variant="outline" onClick={() => exportAssignmentRoster(selectedAssignment)}><Download size={14} /> Export roster CSV</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void toggleArchive(selectedAssignment)}><Archive size={14} /> {selectedAssignment.archived_at ? 'Reopen for students' : 'Close to new submissions'}</Button>{selectedAssignment.archived_at && <span>Archived · student work and grades are preserved</span>}</div>}<div className="assignment-meta"><span>Available {new Date(selectedAssignment.assigned_at).toLocaleString()}</span><span>Due {new Date(selectedAssignment.due_at).toLocaleString()}</span><span>{selectedAssignment.late_policy === 'reject_late' ? 'Late work not accepted' : selectedAssignment.late_policy === 'mark_late' ? 'Late work marked late' : 'Late work accepted'}</span></div>{selectedAssignment.description && <p className="assignment-description">{selectedAssignment.description}</p>}{selectedAssignment.instructions && <div className="assignment-instructions">{selectedAssignment.instructions}</div>}
        {!canManage && <div className="assignment-student-work">{studentSubmission && <div className={`submission-status ${studentSubmission.status}`}><strong>{studentSubmission.status === 'returned' ? `Returned · ${studentSubmission.score}/${selectedAssignment.max_points} points` : 'Submitted'}</strong><span>Submitted {new Date(studentSubmission.submitted_at).toLocaleString()}{studentSubmission.is_late ? ' · Late' : ''}</span>{studentSubmission.feedback && <p>{studentSubmission.feedback}</p>}</div>}{selectedAssignment.archived_at ? <p className="assignment-muted">This assignment is closed. Your previous submission and returned grade remain available above.</p> : studentSubmission && !selectedAssignment.allow_resubmission && studentSubmission.status !== 'returned' ? <p className="assignment-muted">Your work has been submitted.</p> : <form className="assignment-submit-form" onSubmit={event => void submitWork(event, selectedAssignment)}><h4>{studentSubmission ? 'Resubmit your work' : 'Your work'}</h4>{['text_response', 'any'].includes(selectedAssignment.submission_type) && <label>Text response<textarea name="response_text" rows={5} maxLength={20000} defaultValue={studentSubmission?.response_text ?? ''} placeholder="Write your response" /></label>}{['link_submission', 'any'].includes(selectedAssignment.submission_type) && <label>Link<input name="response_url" type="url" defaultValue={studentSubmission?.response_url ?? ''} placeholder="https://" /></label>}{['file_upload', 'any'].includes(selectedAssignment.submission_type) && <label>File upload<input name="submission_file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx,.ppt,.pptx,.xls,.xlsx" />{studentSubmission?.file_name && <small>Current file: {studentSubmission.file_name}</small>}</label>}<Button disabled={busy}><FileUp size={14} /> {busy ? 'Submitting…' : 'Submit work'}</Button></form>}</div>}
        {canManage && <div className="assignment-submissions"><h4>Submission progress <span>{selectedSubmissions.length} submitted</span></h4>{roster.length > 0 && <div className="assignment-roster-summary"><span>{submittedRosterCount} of {roster.length} enrolled students submitted</span><span>{pendingGrades} to grade</span><span>{missingStudents.length} missing</span></div>}{selectedSubmissions.length === 0 && roster.length === 0 ? <p className="assignment-muted">No enrolled students or submissions yet.</p> : selectedSubmissions.map(submission => <article id={`assignment-submission-${submission.id}`} className="assignment-submission-card" key={submission.id}><div className="assignment-submission-person"><strong>{personName(submission.student_id)}</strong><span>{new Date(submission.submitted_at).toLocaleString()}{submission.is_late ? ' · Late' : ''}</span></div>{submission.response_text && <p className="assignment-response-text">{submission.response_text}</p>}{submission.response_url && <a href={submission.response_url} target="_blank" rel="noreferrer">Open submitted link</a>}{submission.storage_path && <button className="assignment-file-link" onClick={() => void downloadSubmission(submission)}><Download size={14} /> {submission.file_name ?? 'Download file'} · {((submission.size_bytes ?? 0) / 1024 / 1024).toFixed(1)} MB</button>}<form className="assignment-grade-form" onSubmit={event => void returnGrade(event, submission, selectedAssignment)}><label>Score<input name="score" type="number" min="0" max={selectedAssignment.max_points} step="0.01" defaultValue={submission.score ?? ''} required /></label><label>Feedback<textarea name="feedback" rows={2} maxLength={10000} defaultValue={submission.feedback ?? ''} placeholder="Optional feedback for the student" /></label><Button size="sm" disabled={busy}><RotateCcw size={13} /> {submission.status === 'returned' ? 'Update returned grade' : 'Return grade'}</Button></form></article>)}{missingStudents.map(person => <article className="assignment-submission-card assignment-submission-missing" key={person.id}><div className="assignment-submission-person"><strong>{personName(person.id)}</strong><span>Not submitted</span></div></article>)}</div>}
      </article>}</div>}
  </section>
}
