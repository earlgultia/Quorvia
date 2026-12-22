import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { Archive, ClipboardList, Copy, Download, Eye, FileUp, Pencil, RefreshCw, RotateCcw, Search, Send, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'

type Topic = { id: string; name: string }
type Assignment = { id: string; class_id: string; topic_id: string | null; grading_period_id: string | null; author_id: string; title: string; instructions: string; description: string; max_points: number; assigned_at: string; due_at: string; submission_type: 'text_response' | 'file_upload' | 'link_submission' | 'any'; late_policy: 'allow_late' | 'mark_late' | 'reject_late'; allow_resubmission: boolean; published_at: string | null; archived_at: string | null }
type Submission = { id: string; assignment_id: string; student_id: string; response_text: string | null; response_url: string | null; storage_path: string | null; file_name: string | null; mime_type: string | null; size_bytes: number | null; status: 'submitted' | 'returned'; score: number | null; feedback: string | null; is_late: boolean; submitted_at: string; returned_at: string | null }
type Person = { id: string; first_name: string; middle_name: string | null; last_name: string; student_number: string | null; enrolled_at?: string | null; requested_at?: string | null }
type AssignmentPreview = { title: string; topic: string; submissionType: string; points: string; assignedAt: string; dueAt: string; latePolicy: string; allowResubmission: boolean; instructions: string; description: string }
type AssignmentDraft = { assignment_id: string; response_text: string; response_url: string; storage_path: string | null; file_name: string | null; mime_type: string | null; size_bytes: number | null; updated_at: string }
type AssignmentFilePreview = { url: string; fileName: string; mimeType: string }

const enrolledByDeadline = (person: Person, dueAt: string) => {
  const enrolledAt = Date.parse(person.enrolled_at ?? person.requested_at ?? '')
  const deadline = Date.parse(dueAt)
  return !Number.isFinite(enrolledAt) || !Number.isFinite(deadline) || enrolledAt <= deadline
}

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
  const notificationArchived = new URLSearchParams(location.search).get('archived') === 'true'
  const notificationTarget = notificationFocus === 'assignment-published' || notificationFocus === 'assignment-review' ? notificationAssignment : notificationSubmission
  const notificationKey = notificationFocus === 'assignment-submission' || notificationFocus === 'assignment-return' || notificationFocus === 'assignment-published' || notificationFocus === 'assignment-review'
    ? `${notificationFocus}:${notificationTarget ?? ''}` : null
  const lastNotificationKey = useRef(notificationKey)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [clock, setClock] = useState(() => Date.now())
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [drafts, setDrafts] = useState<Record<string, AssignmentDraft>>({})
  const [draftSaveStates, setDraftSaveStates] = useState<Record<string, 'saving' | 'saved' | 'error'>>({})
  const draftSaveStatesRef = useRef(draftSaveStates)
  draftSaveStatesRef.current = draftSaveStates
  const [draftFileUploading, setDraftFileUploading] = useState<Record<string, boolean>>({})
  const [people, setPeople] = useState<Person[]>([])
  const [roster, setRoster] = useState<Person[]>([])
  const [selected, setSelected] = useState('')
  const [rosterFilter, setRosterFilter] = useState<'all' | 'needs_grading' | 'returned' | 'missing'>('all')
  const [showArchived, setShowArchived] = useState(false)
  const [showDraftAssignments, setShowDraftAssignments] = useState(false)
  const [assignmentSearch, setAssignmentSearch] = useState('')
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null)
  const [assignmentModalOpen, setAssignmentModalOpen] = useState(false)
  const [assignmentToDiscard, setAssignmentToDiscard] = useState<Assignment | null>(null)
  const [assignmentToToggleArchive, setAssignmentToToggleArchive] = useState<Assignment | null>(null)
  const [responseDraftToDiscard, setResponseDraftToDiscard] = useState<Assignment | null>(null)
  const [discardingResponseDraft, setDiscardingResponseDraft] = useState(false)
  const [assignmentPreview, setAssignmentPreview] = useState<AssignmentPreview | null>(null)
  const [filePreview, setFilePreview] = useState<AssignmentFilePreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const assignmentFormRef = useRef<HTMLFormElement | null>(null)
  const draftsRef = useRef<Record<string, AssignmentDraft>>({})
  const draftTimers = useRef(new Map<string, number>())
  const draftSaveQueues = useRef(new Map<string, Promise<boolean>>())
  const draftFileUploads = useRef(new Set<string>())
  const loadSequence = useRef(0)
  const selectedRef = useRef(selected)
  useEffect(() => { selectedRef.current = selected }, [selected])
  const selectedAssignment = assignments.find(item => item.id === selected) ?? null
  const displayAssignments = canManage
    ? assignments.filter(assignment => showDraftAssignments ? assignment.published_at === null : assignment.published_at !== null)
    : assignments
  const visibleAssignments = displayAssignments.filter(assignment => `${assignment.title} ${assignment.instructions} ${assignment.description}`.toLowerCase().includes(assignmentSearch.trim().toLowerCase()))

  const saveAssignmentDraft = useCallback(async (draft: AssignmentDraft) => {
    if (!supabase) return false
    const client = supabase
    setDraftSaveStates(previous => ({ ...previous, [draft.assignment_id]: 'saving' }))
    const previous = draftSaveQueues.current.get(draft.assignment_id) ?? Promise.resolve(true)
    const request = previous.catch(() => false).then(async () => {
      try {
        const { error: saveError } = await client.from('assignment_submission_drafts').upsert({
          assignment_id: draft.assignment_id, student_id: userId,
          response_text: draft.response_text, response_url: draft.response_url,
          storage_path: draft.storage_path, file_name: draft.file_name, mime_type: draft.mime_type, size_bytes: draft.size_bytes,
        }, { onConflict: 'assignment_id,student_id' })
        setDraftSaveStates(current => ({ ...current, [draft.assignment_id]: saveError ? 'error' : 'saved' }))
        if (saveError) setError(saveError.code === 'PGRST202' || saveError.code === 'PGRST205' || saveError.code === '42P01'
          ? 'Private assignment drafts are not set up yet. Apply Supabase SQL steps 59 and 60.'
          : saveError.code === '42501'
            ? 'Your student access changed. Log in again, then retry saving this draft.'
            : 'Your response draft could not be saved. Check your connection and try again.')
        else setError(current => current.startsWith('Private assignment drafts are not set up yet.') || current.startsWith('Your response draft could not be saved.') ? '' : current)
        return !saveError
      } catch {
        setDraftSaveStates(current => ({ ...current, [draft.assignment_id]: 'error' }))
        setError('Your response draft could not be saved. Check your connection and try again.')
        return false
      }
    })
    draftSaveQueues.current.set(draft.assignment_id, request)
    try { return await request }
    finally { if (draftSaveQueues.current.get(draft.assignment_id) === request) draftSaveQueues.current.delete(draft.assignment_id) }
  }, [userId])

  const updateAssignmentDraft = (assignmentId: string, field: 'response_text' | 'response_url', value: string) => {
    if (draftFileUploads.current.has(assignmentId)) return
    const current = draftsRef.current[assignmentId] ?? { assignment_id: assignmentId, response_text: '', response_url: '', storage_path: null, file_name: null, mime_type: null, size_bytes: null, updated_at: new Date().toISOString() }
    const next = { ...current, [field]: value, updated_at: new Date().toISOString() }
    const nextDrafts = { ...draftsRef.current, [assignmentId]: next }
    draftsRef.current = nextDrafts
    setDrafts(nextDrafts)
    setDraftSaveStates(previous => ({ ...previous, [assignmentId]: 'saving' }))
    const oldTimer = draftTimers.current.get(assignmentId)
    if (oldTimer) window.clearTimeout(oldTimer)
    draftTimers.current.set(assignmentId, window.setTimeout(() => {
      draftTimers.current.delete(assignmentId)
      void saveAssignmentDraft(nextDrafts[assignmentId])
    }, 700))
  }

  const discardAssignmentResponseDraft = async (assignmentId: string) => {
    if (!supabase) return
    const draft = draftsRef.current[assignmentId]
    if (!draft || draftSaveStates[assignmentId] === 'saving') return
    setDiscardingResponseDraft(true); setError('')
    const timer = draftTimers.current.get(assignmentId)
    if (timer) { window.clearTimeout(timer); draftTimers.current.delete(assignmentId) }
    try {
      const pendingSave = draftSaveQueues.current.get(assignmentId)
      if (pendingSave) await pendingSave
      const { error: deleteError } = await supabase.from('assignment_submission_drafts').delete().eq('assignment_id', assignmentId).eq('student_id', userId)
      if (deleteError) { setError('Your saved response draft could not be discarded. Check your connection and try again.'); return }
      const nextDrafts = { ...draftsRef.current }
      delete nextDrafts[assignmentId]
      draftsRef.current = nextDrafts
      setDrafts(nextDrafts)
      setDraftSaveStates(previous => { const next = { ...previous }; delete next[assignmentId]; return next })
      setResponseDraftToDiscard(null)
      if (draft.storage_path) {
        try {
          const { error: fileError } = await supabase.storage.from('assignment-submissions').remove([draft.storage_path])
          if (fileError) setError(`The draft was discarded, but its uploaded file could not be removed: ${fileError.message}`)
        } catch {
          setError('The response draft was discarded, but its uploaded file could not be removed. Contact your teacher if the file remains visible.')
        }
      }
      setNotice('Saved assignment draft discarded.')
    } catch {
      setError('Your saved response draft could not be discarded. Check your connection and try again.')
    } finally {
      setDiscardingResponseDraft(false)
    }
  }

  useEffect(() => () => {
    for (const [assignmentId, timer] of draftTimers.current.entries()) {
      window.clearTimeout(timer)
      const draft = draftsRef.current[assignmentId]
      if (draft) void saveAssignmentDraft(draft)
    }
    draftTimers.current.clear()
  }, [saveAssignmentDraft])

  useEffect(() => {
    const retryDrafts = () => {
      if (!navigator.onLine) return
      for (const [assignmentId, state] of Object.entries(draftSaveStates)) {
        const draft = draftsRef.current[assignmentId]
        if (state === 'error' && draft) void saveAssignmentDraft(draft)
      }
    }
    window.addEventListener('online', retryDrafts)
    return () => window.removeEventListener('online', retryDrafts)
  }, [draftSaveStates, saveAssignmentDraft])

  const saveAssignmentDraftFile = async (assignment: Assignment, file?: File) => {
    if (!supabase || !file) return
    if (!allowedTypes.has(file.type) || file.size === 0 || file.size > maxSize) {
      setError('Choose a supported PDF, image, text, or Office file under 25 MB.')
      setDraftSaveStates(previous => ({ ...previous, [assignment.id]: 'error' }))
      return
    }
    if (draftFileUploads.current.has(assignment.id)) {
      setError('Wait for the current file upload to finish before choosing another file.')
      return
    }
    draftFileUploads.current.add(assignment.id)
    setDraftFileUploading(current => ({ ...current, [assignment.id]: true }))
    setDraftSaveStates(current => ({ ...current, [assignment.id]: 'saving' }))
    const pendingTimer = draftTimers.current.get(assignment.id)
    if (pendingTimer) { window.clearTimeout(pendingTimer); draftTimers.current.delete(assignment.id) }
    const pendingSave = draftSaveQueues.current.get(assignment.id)
    if (pendingSave) await pendingSave
    const previous = draftsRef.current[assignment.id] ?? { assignment_id: assignment.id, response_text: '', response_url: '', storage_path: null, file_name: null, mime_type: null, size_bytes: null, updated_at: new Date().toISOString() }
    const safeName = file.name.replace(/[^\w.-]/g, '_').slice(-180)
    const path = `${classId}/${assignment.id}/${userId}/${crypto.randomUUID()}-${safeName}`
    setDraftSaveStates(state => ({ ...state, [assignment.id]: 'saving' }))
    try {
      const { error: uploadError } = await supabase.storage.from('assignment-submissions').upload(path, file, { contentType: file.type, upsert: false })
      if (uploadError) { setDraftSaveStates(state => ({ ...state, [assignment.id]: 'error' })); setError('The file could not be uploaded. Your text and link draft are unchanged; choose the file again after checking your connection.'); return }
      const latest = draftsRef.current[assignment.id] ?? previous
      const next = { ...latest, storage_path: path, file_name: file.name, mime_type: file.type, size_bytes: file.size, updated_at: new Date().toISOString() }
      const nextDrafts = { ...draftsRef.current, [assignment.id]: next }
      draftsRef.current = nextDrafts
      setDrafts(nextDrafts)
      if (await saveAssignmentDraft(next)) {
        if (previous.storage_path) {
          try { await supabase.storage.from('assignment-submissions').remove([previous.storage_path]) } catch { /* The replacement is saved; old-file cleanup can be retried. */ }
        }
        setError(current => current.startsWith('Private assignment drafts are not set up yet.') || current.startsWith('Your response draft could not be saved.') ? '' : current)
      } else {
        await supabase.storage.from('assignment-submissions').remove([path])
        const latest = draftsRef.current[assignment.id] ?? previous
        const restoredDraft = { ...latest, storage_path: previous.storage_path, file_name: previous.file_name, mime_type: previous.mime_type, size_bytes: previous.size_bytes }
        const restored = { ...draftsRef.current, [assignment.id]: restoredDraft }
        draftsRef.current = restored
        setDrafts(restored)
        /* saveAssignmentDraft already supplied the specific setup, permission, or connection error. */
      }
    } catch (cause) {
      try { await supabase.storage.from('assignment-submissions').remove([path]) } catch { /* Preserve the upload error if cleanup is unavailable. */ }
      const latest = draftsRef.current[assignment.id] ?? previous
      const restoredDraft = { ...latest, storage_path: previous.storage_path, file_name: previous.file_name, mime_type: previous.mime_type, size_bytes: previous.size_bytes }
      const restored = { ...draftsRef.current, [assignment.id]: restoredDraft }
      draftsRef.current = restored
      setDrafts(restored)
      setDraftSaveStates(state => ({ ...state, [assignment.id]: 'error' }))
      setError('The file could not be saved to your private draft. Your previous draft is unchanged; choose the file again and retry.')
    } finally {
      draftFileUploads.current.delete(assignment.id)
      setDraftFileUploading(current => { const next = { ...current }; delete next[assignment.id]; return next })
    }
  }

  const removeAssignmentDraftFile = async (assignmentId: string) => {
    if (!supabase) return
    const current = draftsRef.current[assignmentId]
    if (!current?.storage_path) return
    setDraftSaveStates(state => ({ ...state, [assignmentId]: 'saving' }))
    const next = { ...current, storage_path: null, file_name: null, mime_type: null, size_bytes: null, updated_at: new Date().toISOString() }
    const nextDrafts = { ...draftsRef.current, [assignmentId]: next }
    draftsRef.current = nextDrafts
    setDrafts(nextDrafts)
    try {
      if (await saveAssignmentDraft(next)) {
        try {
          const { error: removeError } = await supabase.storage.from('assignment-submissions').remove([current.storage_path])
          if (removeError) setError(`The file was removed from your draft, but storage cleanup failed: ${removeError.message}`)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'The draft was updated, but its file could not be removed from storage.')
        }
      } else {
        const restored = { ...draftsRef.current, [assignmentId]: current }
        draftsRef.current = restored
        setDrafts(restored)
        setError('Could not update your saved draft. Please try again.')
      }
    } catch (cause) {
      const restored = { ...draftsRef.current, [assignmentId]: current }
      draftsRef.current = restored
      setDrafts(restored)
      setDraftSaveStates(state => ({ ...state, [assignmentId]: 'error' }))
      setError(cause instanceof Error ? cause.message : 'Could not update your saved draft. Please try again.')
    }
  }

  const downloadAssignmentDraftFile = async (assignmentId: string) => {
    if (!supabase) return
    const draft = draftsRef.current[assignmentId]
    if (!draft?.storage_path) return
    try {
      const { data, error: downloadError } = await supabase.storage.from('assignment-submissions').createSignedUrl(draft.storage_path, 60, { download: draft.file_name ?? true })
      if (downloadError) setError(downloadError.message)
      else window.location.assign(data.signedUrl)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not download the draft file.')
    }
  }

  const canPreviewAssignmentFile = (fileName: string | null, mimeType: string | null) =>
    mimeType === 'application/pdf' || mimeType?.startsWith('image/') === true || /\.(pdf|jpe?g|png|webp)$/i.test(fileName ?? '')

  const previewAssignmentFile = async (path: string | null, fileName: string | null, mimeType: string | null) => {
    if (!supabase || !path) return
    try {
      const { data, error: previewError } = await supabase.storage.from('assignment-submissions').createSignedUrl(path, 60, { download: false })
      if (previewError) setError(previewError.message)
      else setFilePreview({ url: data.signedUrl, fileName: fileName ?? 'Submitted file', mimeType: mimeType ?? '' })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open this submitted file.')
    }
  }

  useEffect(() => {
    if (!filePreview) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setFilePreview(null) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [filePreview])

  useEffect(() => {
    const openAction = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== 'assignment') return
      assignmentFormRef.current?.reset()
      setEditingAssignmentId(null)
      setAssignmentPreview(null)
      setError('')
      setNotice('')
      setAssignmentModalOpen(true)
    }
    window.addEventListener('quorvia:classwork-action', openAction)
    return () => window.removeEventListener('quorvia:classwork-action', openAction)
  }, [])

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    if (!supabase) { setLoading(false); return }
    const now = new Date().toISOString()
    const query = supabase.from('assignments').select(fields).eq('class_id', classId)
    const { data, error: queryError } = canManage
      ? await (showArchived ? query.not('archived_at', 'is', null) : query.is('archived_at', null)).order('due_at', { ascending: true })
      : await query.lte('published_at', now).order('due_at', { ascending: true })
    if (!isLatest()) return
    if (queryError) { setError(queryError.message); setLoading(false); return }
    const rows = (data ?? []) as Assignment[]
    const ids = rows.map(row => row.id)
    let results: Submission[] = []
    if (ids.length) {
      const { data: submissionRows, error: submissionError } = await supabase.from('assignment_submissions').select(submissionFields).in('assignment_id', ids).order('submitted_at', { ascending: false })
      if (!isLatest()) return
      if (submissionError) setError(submissionError.message)
      results = (submissionRows ?? []) as Submission[]
    }
    if (!canManage && ids.length) {
      const { data: draftRows, error: draftError } = await supabase.from('assignment_submission_drafts').select('assignment_id,response_text,response_url,storage_path,file_name,mime_type,size_bytes,updated_at').in('assignment_id', ids)
      if (!isLatest()) return
      if (draftError) setError(`Apply Supabase SQL steps 59 and 60 to enable private assignment drafts. ${draftError.message}`)
      else {
        const serverDrafts = (draftRows ?? []) as AssignmentDraft[]
        const serverIds = new Set(serverDrafts.map(draft => draft.assignment_id))
        const nextDrafts = Object.fromEntries(serverDrafts.map(serverDraft => {
          const localDraft = draftsRef.current[serverDraft.assignment_id]
          const localState = draftSaveStatesRef.current[serverDraft.assignment_id]
          const localIsNewer = localDraft && new Date(localDraft.updated_at).getTime() > new Date(serverDraft.updated_at).getTime()
          return [serverDraft.assignment_id, localDraft && (localState === 'saving' || localState === 'error' || localIsNewer) ? localDraft : serverDraft]
        }))
        // Preserve a fresh local response when a refresh returns before its first save completes.
        for (const [assignmentId, localDraft] of Object.entries(draftsRef.current)) {
          if (ids.includes(assignmentId) && !serverIds.has(assignmentId)
            && ['saving', 'error'].includes(draftSaveStatesRef.current[assignmentId] ?? '')) {
            nextDrafts[assignmentId] = localDraft
          }
        }
        draftsRef.current = nextDrafts
        setDrafts(nextDrafts)
        setDraftSaveStates(previous => Object.fromEntries(Object.keys(nextDrafts).map(id => [
          id,
          previous[id] === 'saving' || previous[id] === 'error' ? previous[id] : 'saved' as const,
        ])))
      }
    } else if (!canManage) {
      draftsRef.current = {}
      setDrafts({})
      setDraftSaveStates({})
    }
    const visibleRows = canManage ? rows : rows.filter(row => !row.archived_at || results.some(submission => submission.assignment_id === row.id))
    setAssignments(visibleRows)
    const preferredRows = canManage
      ? visibleRows.filter(row => showDraftAssignments ? row.published_at === null : row.published_at !== null)
      : visibleRows
    if (!preferredRows.some(row => row.id === selectedRef.current)) {
      selectedRef.current = preferredRows[0]?.id ?? ''
      setSelected(selectedRef.current)
    }
    setSubmissions(results)
    if (canManage) {
      const { data: enrollmentRows, error: enrollmentError } = await supabase.from('class_enrollments').select('student_id,enrolled_at,requested_at').eq('class_id', classId).eq('status', 'enrolled')
      if (!isLatest()) return
      if (enrollmentError) setError(enrollmentError.message)
      const enrolledIds = (enrollmentRows ?? []).map(row => row.student_id)
      const studentIds = [...new Set([...enrolledIds, ...results.map(row => row.student_id)])]
      if (studentIds.length) {
        const { data: profileRows, error: profileError } = await supabase.from('profiles').select('id,first_name,middle_name,last_name,student_number').in('id', studentIds)
        if (!isLatest()) return
        if (profileError) setError(profileError.message)
        const profiles = (profileRows ?? []) as Person[]
        setPeople(profiles)
        const enrollmentByStudent = new Map((enrollmentRows ?? []).map(row => [row.student_id, { enrolled_at: row.enrolled_at, requested_at: row.requested_at }]))
        setRoster(profiles.filter(person => enrolledIds.includes(person.id)).map(person => ({ ...person, ...enrollmentByStudent.get(person.id) })))
      } else { setPeople([]); setRoster([]) }
    } else { setPeople([]); setRoster([]) }
    setLoading(false)
  }, [canManage, classId, showArchived, showDraftAssignments])

  const refreshAssignments = async () => {
    setRefreshing(true)
    setError('')
    try { await load() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not refresh assignments.') }
    finally { setRefreshing(false) }
  }
  useEffect(() => {
    void load()
    return () => { loadSequence.current += 1 }
  }, [load])
  useEffect(() => {
    let refreshTimer: number | undefined
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'hidden') return
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => { void load() }, 160)
    }
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearTimeout(refreshTimer)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [load])
  useEffect(() => {
    const refreshClock = () => setClock(Date.now())
    const nextTransition = assignments
      .flatMap(assignment => [new Date(assignment.assigned_at).getTime(), new Date(assignment.due_at).getTime()])
      .filter(time => Number.isFinite(time) && time > clock)
      .sort((first, second) => first - second)[0]
    const timer = nextTransition ? window.setTimeout(refreshClock, Math.max(0, nextTransition - clock + 20)) : null
    window.addEventListener('focus', refreshClock)
    document.addEventListener('visibilitychange', refreshClock)
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      window.removeEventListener('focus', refreshClock)
      document.removeEventListener('visibilitychange', refreshClock)
    }
  }, [assignments, clock])
  useEffect(() => {
    if (!supabase) return
    const client = supabase
    let refreshTimer: number | undefined
    const channel = client.channel(`assignment-grading-updates-${classId}-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${userId}` }, payload => {
        const notification = payload.new as { event_key?: string; class_id?: string | null }
        const eventKey = notification.event_key ?? ''
        if (notification.class_id && notification.class_id !== classId) return
        const refreshForEvent = canManage
          ? eventKey.startsWith('assignment-submission:')
          : eventKey.startsWith('assignment:') || eventKey.startsWith('assignment-return:')
        if (!refreshForEvent) return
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
  useEffect(() => { if (notificationKey) setAssignmentSearch('') }, [notificationKey])
  useEffect(() => {
    const focus = notificationFocus
    if (loading || (focus !== 'assignment-submission' && focus !== 'assignment-return' && focus !== 'assignment-published' && focus !== 'assignment-review')) return
    const submissionId = focus === 'assignment-published' || focus === 'assignment-review' ? null : notificationSubmission
    const assignmentId = focus === 'assignment-published' || focus === 'assignment-review' ? notificationAssignment : null
    const targetSubmission = submissionId ? submissions.find(item => item.id === submissionId) : null
    if (assignmentId && notificationArchived && !showArchived) {
      setShowArchived(true)
      return
    }
    if (assignmentId && assignments.some(item => item.id === assignmentId) && showDraftAssignments) {
      setShowDraftAssignments(false)
      return
    }
    if (assignmentId && assignments.some(item => item.id === assignmentId) && (selected !== assignmentId || (focus === 'assignment-review' && rosterFilter !== 'needs_grading'))) {
      if (selected !== assignmentId) setSelected(assignmentId)
      if (focus === 'assignment-review' && rosterFilter !== 'needs_grading') setRosterFilter('needs_grading')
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
    const targetId = targetSubmission ? `assignment-submission-${targetSubmission.id}` : assignmentId ? `assignment-${assignmentId}-submissions` : 'assignments-panel'
    const frame = window.requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return () => window.cancelAnimationFrame(frame)
  }, [assignments, loading, notificationArchived, notificationAssignment, notificationFocus, notificationSubmission, location.search, rosterFilter, selected, showArchived, showDraftAssignments, submissions])
  const selectedSubmissions = useMemo(() => submissions.filter(row => row.assignment_id === selected), [submissions, selected])
  const expectedRoster = useMemo(() => {
    if (!selectedAssignment) return roster
    return roster.filter(person => enrolledByDeadline(person, selectedAssignment.due_at))
  }, [roster, selectedAssignment])
  const excludedAfterEnrollment = useMemo(() => {
    if (!selectedAssignment) return []
    const dueAt = Date.parse(selectedAssignment.due_at)
    if (!Number.isFinite(dueAt)) return []
    return roster.filter(person => {
      const enrolledAt = Date.parse(person.enrolled_at ?? person.requested_at ?? '')
      return Number.isFinite(enrolledAt) && enrolledAt > dueAt
    })
  }, [roster, selectedAssignment])
  const notSubmittedStudents = useMemo(() => expectedRoster.filter(person => !selectedSubmissions.some(submission => submission.student_id === person.id)), [expectedRoster, selectedSubmissions])
  const assignmentPastDue = Boolean(selectedAssignment && Date.parse(selectedAssignment.due_at) <= clock)
  const missingStudents = assignmentPastDue ? notSubmittedStudents : []
  const displayedUnsubmittedStudents = assignmentPastDue ? missingStudents : notSubmittedStudents
  const unassignedAtEnrollment = useMemo(() => excludedAfterEnrollment.filter(person => !selectedSubmissions.some(submission => submission.student_id === person.id)), [excludedAfterEnrollment, selectedSubmissions])
  const filteredSubmissions = useMemo(() => selectedSubmissions
    .filter(submission => rosterFilter === 'all' || (rosterFilter === 'needs_grading' && submission.status === 'submitted') || (rosterFilter === 'returned' && submission.status === 'returned'))
    .sort((a, b) => Number(a.status === 'returned') - Number(b.status === 'returned') || new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()), [selectedSubmissions, rosterFilter])
  const showMissingStudents = rosterFilter === 'all' || rosterFilter === 'missing'
  const submittedRosterCount = expectedRoster.length - notSubmittedStudents.length
  const pendingGrades = selectedSubmissions.filter(submission => submission.status === 'submitted').length

  const createAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const formElement = event.currentTarget
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const publishNow = submitter?.value !== 'draft'
    const form = new FormData(formElement)
    const title = String(form.get('title') ?? '').trim()
    const assignedDate = new Date(String(form.get('assigned_at') ?? ''))
    const dueDate = new Date(String(form.get('due_at') ?? ''))
    const maximum = Number(form.get('max_points'))
    if (!title || !Number.isFinite(maximum) || maximum <= 0 || !Number.isFinite(assignedDate.getTime()) || !Number.isFinite(dueDate.getTime()) || dueDate <= assignedDate) { setError('Add a title, a valid point value, and a due date after the assigned date.'); return }
    const values = { topic_id: String(form.get('topic_id') ?? '') || null, grading_period_id: null, title, instructions: String(form.get('instructions') ?? ''), description: String(form.get('description') ?? ''), max_points: maximum, assigned_at: assignedDate.toISOString(), due_at: dueDate.toISOString(), submission_type: String(form.get('submission_type')) as Assignment['submission_type'], late_policy: String(form.get('late_policy')) as Assignment['late_policy'], allow_resubmission: form.get('allow_resubmission') === 'on' }
    setBusy(true); setError(''); setNotice('')
    try {
      const existingAssignment = assignments.find(assignment => assignment.id === editingAssignmentId)
      const publication = publishNow ? new Date().toISOString() : null
      let savedAssignmentId = editingAssignmentId
      let saveError: { code?: string } | null = null
      let saveConflict = false
      if (editingAssignmentId) {
        const { data, error } = await supabase.from('assignments').update({ ...values, ...(existingAssignment?.published_at === null ? { published_at: publication } : {}) }).eq('id', editingAssignmentId).eq('class_id', classId).select('id').maybeSingle()
        saveError = error
        saveConflict = !error && !data
      } else {
        const { data, error } = await supabase.from('assignments').insert({ class_id: classId, author_id: userId, ...values, published_at: publication }).select('id').single()
        savedAssignmentId = data?.id ?? null
        saveError = error
      }
      if (saveError) setError(saveError.code === '42501' ? 'Your teacher access changed. Refresh the page, then try again.' : 'This assignment could not be saved. Check your connection and try again.')
      else if (saveConflict) setError('This assignment was changed or removed in another tab. Refresh the list, then review your changes before saving again.')
      else { const wasEditing = Boolean(editingAssignmentId); const viewChanges = showDraftAssignments !== !publishNow; formElement.reset(); setEditingAssignmentId(null); setNotice(publishNow ? wasEditing ? 'Assignment saved.' : 'Assignment published.' : 'Assignment draft saved.'); setAssignmentModalOpen(false); setShowDraftAssignments(!publishNow); if (savedAssignmentId) setSelected(savedAssignmentId); if (!viewChanges) await load() }
    } catch {
      setError('This assignment could not be saved. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const publishAssignmentDraft = async (assignment: Assignment) => {
    if (!supabase || assignment.published_at !== null) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: publishError } = await supabase.from('assignments').update({ published_at: new Date().toISOString() }).eq('id', assignment.id).eq('class_id', classId).is('published_at', null).select('id').maybeSingle()
      if (publishError) setError(publishError.code === '42501' ? 'Your teacher access changed. Refresh the page, then try again.' : 'This assignment could not be published. Check your connection and try again.')
      else if (!data) { setNotice('This draft was already changed in another tab. The list has been refreshed.'); await load() }
      else { setNotice('Assignment published for enrolled students.'); const leavingDrafts = showDraftAssignments; setShowDraftAssignments(false); if (!leavingDrafts) await load() }
    } catch {
      setError('This assignment could not be published. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const discardAssignmentDraft = async (assignment: Assignment) => {
    if (!supabase || assignment.published_at !== null) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: deleteError } = await supabase.from('assignments').delete().eq('id', assignment.id).eq('class_id', classId).is('published_at', null).select('id').maybeSingle()
      if (deleteError) setError(deleteError.code === '42501' ? 'Your teacher access changed. Refresh the page, then try again.' : 'This draft could not be discarded. Check your connection and try again.')
      else if (!data) { setAssignmentToDiscard(null); setNotice('This draft was already changed in another tab. The list has been refreshed.'); await load() }
      else { setAssignmentToDiscard(null); setNotice('Assignment draft discarded.'); setSelected(''); await load() }
    } catch {
      setError('This draft could not be discarded. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const cancelAssignmentEdit = () => {
    assignmentFormRef.current?.reset()
    setEditingAssignmentId(null)
    setAssignmentPreview(null)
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
    setAssignmentPreview(null)
    setNotice(assignment.published_at === null ? 'Editing this draft. It remains visible only to you until you publish it.' : 'Editing this assignment. Its changes will be visible to enrolled students after saving.')
    setEditingAssignmentId(assignment.id)
    setAssignmentModalOpen(true)
  }

  const duplicateAssignment = (assignment: Assignment) => {
    const form = assignmentFormRef.current
    if (!form) return
    const values: Record<string, string | boolean> = {
      title: `Copy of ${assignment.title}`.slice(0, 180),
      topic_id: assignment.topic_id ?? '',
      submission_type: assignment.submission_type,
      max_points: String(assignment.max_points),
      assigned_at: toLocalInput(new Date()),
      due_at: toLocalInput(new Date(Date.now() + 7 * 86400000)),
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
    setEditingAssignmentId(null)
    setAssignmentPreview(null)
    setError('')
    setNotice('Review the copied assignment and dates, then publish it when it is ready.')
    setAssignmentModalOpen(true)
  }

  const previewAssignment = () => {
    const form = assignmentFormRef.current
    if (!form) return
    const values = new FormData(form)
    const formatDate = (value: FormDataEntryValue | null) => {
      const date = new Date(String(value ?? ''))
      return Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Not set'
    }
    const type = String(values.get('submission_type') ?? 'text_response')
    const late = String(values.get('late_policy') ?? 'mark_late')
    setAssignmentPreview({
      title: String(values.get('title') ?? '').trim() || 'Untitled assignment',
      topic: topics.find(topic => topic.id === String(values.get('topic_id') ?? ''))?.name ?? 'General',
      submissionType: ({ text_response: 'Text response', file_upload: 'File upload', link_submission: 'Web link', any: 'Text, link, or file' } as Record<string, string>)[type] ?? 'Text response',
      points: String(values.get('max_points') ?? '0'),
      assignedAt: formatDate(values.get('assigned_at')),
      dueAt: formatDate(values.get('due_at')),
      latePolicy: ({ mark_late: 'Late work is accepted and marked late', allow_late: 'Late work is accepted without a late mark', reject_late: 'Late work is not accepted' } as Record<string, string>)[late] ?? 'Late policy not set',
      allowResubmission: values.get('allow_resubmission') === 'on',
      instructions: String(values.get('instructions') ?? '').trim(),
      description: String(values.get('description') ?? '').trim(),
    })
  }

  const submitWork = async (event: FormEvent<HTMLFormElement>, assignment: Assignment) => {
    event.preventDefault()
    if (!supabase) return
    if (Date.now() < new Date(assignment.assigned_at).getTime()) {
      setError(`This assignment opens ${new Date(assignment.assigned_at).toLocaleString()}. You can prepare a draft now, then submit after it opens.`)
      return
    }
    if (Date.now() > new Date(assignment.due_at).getTime() && assignment.late_policy === 'reject_late') {
      setError('The due date has passed and late work is not accepted for this assignment.')
      return
    }
    const form = new FormData(event.currentTarget)
    const text = String(form.get('response_text') ?? '').trim() || null
    const url = String(form.get('response_url') ?? '').trim() || null
    const file = form.get('submission_file') as File | null
    const existing = submissions.find(row => row.assignment_id === assignment.id && row.student_id === userId)
    if (existing && !assignment.allow_resubmission) { setError('You have already submitted this assignment.'); return }
    if (assignment.submission_type === 'text_response' && !text) { setError('Enter your response before submitting.'); return }
    if (assignment.submission_type === 'link_submission' && !url) { setError('Add a link before submitting.'); return }
    const savedDraft = draftsRef.current[assignment.id]
    if (assignment.submission_type === 'any' && !text && !url && !(file && file.size > 0) && !savedDraft?.storage_path) { setError('Add a text response, link, or file before submitting.'); return }
    if (assignment.submission_type === 'file_upload' && !((file && file.size > 0) || savedDraft?.storage_path)) { setError('Choose a file and wait for the private draft upload to finish before submitting.'); return }
    if (file && file.size > 0 && (!allowedTypes.has(file.type) || file.size > maxSize)) { setError('Choose a supported PDF, image, text, or Office file under 25 MB.'); return }
    if (url) { try { const parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error() } catch { setError('Enter a valid web link beginning with http:// or https://.'); return } }
    const draftTimer = draftTimers.current.get(assignment.id)
    if (draftTimer) { window.clearTimeout(draftTimer); draftTimers.current.delete(assignment.id) }
    const finalDraft = { ...savedDraft, assignment_id: assignment.id, response_text: text ?? '', response_url: url ?? '', updated_at: new Date().toISOString() }
    draftsRef.current = { ...draftsRef.current, [assignment.id]: finalDraft }
    setDrafts(draftsRef.current)
    setBusy(true); setError(''); setNotice('')
    let path: string | null = finalDraft.storage_path
    let uploadedName = finalDraft.file_name
    let uploadedMime = finalDraft.mime_type
    let uploadedSize = finalDraft.size_bytes
    let draftWasSaved = false
    try {
      draftWasSaved = await saveAssignmentDraft(finalDraft)
      if (file && file.size > 0) {
        const safeName = file.name.replace(/[^\w.-]/g, '_').slice(-180)
        path = `${classId}/${assignment.id}/${userId}/${crypto.randomUUID()}-${safeName}`
        const { error: uploadError } = await supabase.storage.from('assignment-submissions').upload(path, file, { contentType: file.type, upsert: false })
        if (uploadError) { setError('The file could not be uploaded. Your response is still in this form; check your connection and try again.'); return }
        uploadedName = file.name; uploadedMime = file.type; uploadedSize = file.size
      }
      const { error: submitError } = await supabase.rpc('submit_assignment_work', { target_assignment: assignment.id, entered_text: text, entered_url: url, uploaded_path: path, uploaded_name: path ? uploadedName : null, uploaded_mime: path ? uploadedMime : null, uploaded_size: path ? uploadedSize : null })
      if (submitError) {
        if (path && path !== finalDraft.storage_path) await supabase.storage.from('assignment-submissions').remove([path])
        setError(submitError.code === '28000'
          ? `Your sign-in session expired. Log in again, then submit again. ${draftWasSaved ? 'Your response draft is saved.' : 'Your response is still in this form; keep the page open.'}`
          : submitError.code === '22023'
            ? 'This assignment is not available for submission. Refresh the classwork list.'
            : submitError.code === '42501'
              ? `You no longer have access to this class. ${draftWasSaved ? 'Your response draft remains saved.' : 'Your response is still in this form; keep the page open.'} Contact your teacher.`
              : submitError.code === '23514'
                ? 'The assignment rules rejected this submission. Check the due date, response type, and uploaded file, then try again.'
                : draftWasSaved ? 'Your work was not submitted. Your response draft remains saved; check your connection and try again.' : 'Your work was not submitted. Your response is still in this form; keep the page open and retry.')
        return
      }
      if (existing?.storage_path && existing.storage_path !== path) {
        try { await supabase.storage.from('assignment-submissions').remove([existing.storage_path]) } catch { /* Submission succeeded; cleanup can be retried separately. */ }
      }
      const timer = draftTimers.current.get(assignment.id)
      if (timer) { window.clearTimeout(timer); draftTimers.current.delete(assignment.id) }
      const nextDrafts = { ...draftsRef.current }; delete nextDrafts[assignment.id]
      draftsRef.current = nextDrafts; setDrafts(nextDrafts)
      setDraftSaveStates(previous => { const next = { ...previous }; delete next[assignment.id]; return next })
      try { await supabase.from('assignment_submission_drafts').delete().eq('assignment_id', assignment.id).eq('student_id', userId) } catch { /* Keep the submitted work successful if draft cleanup is offline. */ }
      if (finalDraft.storage_path && finalDraft.storage_path !== path) {
        try { await supabase.storage.from('assignment-submissions').remove([finalDraft.storage_path]) } catch { /* Keep the submitted work successful if file cleanup is offline. */ }
      }
      setError(''); setNotice('Your work was submitted.'); await load()
    } catch {
      if (path && path !== finalDraft.storage_path) {
        try { await supabase.storage.from('assignment-submissions').remove([path]) } catch { /* Keep the submission error visible if cleanup is unavailable. */ }
      }
      setError(draftWasSaved ? 'Your work could not be submitted. Your response draft remains saved; check your connection and try again.' : 'Your work could not be submitted. Your response is still in this form; keep the page open and retry.')
    } finally {
      setBusy(false)
    }
  }

  const returnGrade = async (event: FormEvent<HTMLFormElement>, submission: Submission, assignment: Assignment) => {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const score = Number(form.get('score'))
    if (!Number.isFinite(score) || score < 0 || score > assignment.max_points) { setError(`Score must be between 0 and ${assignment.max_points}.`); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: gradeError } = await supabase.rpc('return_assignment_grade', { target_submission: submission.id, awarded_score: score, teacher_feedback: String(form.get('feedback') ?? '') })
      if (gradeError) setError(gradeError.code === 'PGRST202' || gradeError.code === '42883'
        ? 'Assignment grading is not set up yet. Apply Supabase SQL step 11.'
        : gradeError.code === '42501'
          ? 'Only the assigned teacher can grade this submission.'
          : gradeError.code === '22023'
            ? 'This submission is no longer available. Refresh the grading list.'
            : gradeError.code === '23514'
              ? 'The score or feedback is outside the allowed limits. Review the form and try again.'
              : 'The grade could not be returned. Check your connection and try again.')
      else { setNotice('Grade returned to student.'); await load() }
    } catch {
      setError('The grade could not be returned. Your entered score and feedback are still here; check your connection and retry.')
    } finally { setBusy(false) }
  }

  const toggleArchive = async (assignment: Assignment) => {
    if (!supabase) return
    const closing = assignment.archived_at === null
    setBusy(true); setError(''); setNotice('')
    try {
      const update = supabase.from('assignments').update({ archived_at: closing ? new Date().toISOString() : null }).eq('id', assignment.id).eq('class_id', classId)
      const { data, error: updateError } = assignment.archived_at
        ? await update.eq('archived_at', assignment.archived_at).select('id').maybeSingle()
        : await update.is('archived_at', null).select('id').maybeSingle()
      setAssignmentToToggleArchive(null)
      if (updateError) setError(updateError.code === '42501'
        ? 'Only the assigned teacher can change this assignment.'
        : 'The assignment status could not be changed. Check your connection and try again.')
      else if (!data) { setNotice('This assignment was already changed in another tab. The list has been refreshed.'); await load() }
      else {
        setNotice(closing ? 'Assignment closed. Existing submissions and grades are preserved.' : 'Assignment reopened for students.')
        setShowArchived(closing)
      }
    } catch {
      setError('The assignment status could not be changed. Check your connection and try again.')
    } finally { setBusy(false) }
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
        const enrollment = roster.find(person => person.id === studentId)
        const status = submission ? submission.status === 'returned' ? 'Returned' : 'Needs grading'
          : enrollment && !enrolledByDeadline(enrollment, assignment.due_at) ? 'Joined after due date · not expected to submit'
            : Date.parse(assignment.due_at) > clock ? 'Not submitted yet' : 'Missing'
        return [student?.student_number ?? '', personName(studentId), status, submission?.submitted_at ? new Date(submission.submitted_at).toLocaleString() : '', submission?.is_late ? 'Yes' : 'No', submission?.score ?? '', assignment.max_points, submission?.feedback ?? '']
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
    <div className="classwork-header"><div><div className="eyebrow eyebrow-dark">ASSIGNMENTS</div><h2>Assignments</h2><p>{canManage ? 'Publish work, review submissions, and return grades.' : 'View class assignments and submit your work here.'}</p></div>{canManage ? <div className="assignment-archive-toolbar"><Button type="button" size="sm" onClick={() => { assignmentFormRef.current?.reset(); setEditingAssignmentId(null); setAssignmentPreview(null); setError(''); setNotice(''); setAssignmentModalOpen(true) }}><Send size={14} /> Create assignment</Button><Button type="button" variant="outline" size="sm" onClick={() => { const next = !showDraftAssignments; setShowArchived(false); setShowDraftAssignments(next); const nextRows = assignments.filter(item => next ? item.published_at === null : item.published_at !== null); setSelected(nextRows[0]?.id ?? '') }}>{showDraftAssignments ? 'Published assignments' : 'Draft assignments'}</Button><Button type="button" variant="outline" size="sm" onClick={() => { setShowDraftAssignments(false); setShowArchived(value => !value) }}>{showArchived ? 'Active assignments' : 'Archived assignments'}</Button><span className="classwork-count">{displayAssignments.length} {showDraftAssignments ? 'drafts' : displayAssignments.length === 1 ? 'assignment' : 'assignments'}</span></div> : <div className="classwork-count">{assignments.length} {assignments.length === 1 ? 'assignment' : 'assignments'}</div>}</div>
    {error && <div className="inline-error classwork-load-error" role="alert"><span>{error}</span><Button type="button" size="sm" variant="outline" disabled={refreshing} onClick={() => void refreshAssignments()}><RefreshCw size={13} className={refreshing ? 'is-spinning' : ''} />{refreshing ? 'Retrying...' : 'Retry'}</Button></div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {displayAssignments.length > 0 && <label className="classwork-search"><Search size={15} /><input type="search" aria-label="Search assignments" placeholder="Search assignments" value={assignmentSearch} onChange={event => { const value = event.target.value; const matches = displayAssignments.filter(item => `${item.title} ${item.instructions} ${item.description}`.toLowerCase().includes(value.trim().toLowerCase())); setAssignmentSearch(value); if (!matches.some(item => item.id === selected)) setSelected(matches[0]?.id ?? '') }} /><span>{visibleAssignments.length} of {displayAssignments.length}</span></label>}

    {canManage && createPortal(<div className={`classwork-modal-backdrop ${assignmentModalOpen ? '' : 'is-closed'}`} onMouseDown={event => { if (event.target === event.currentTarget && !busy) setAssignmentModalOpen(false) }}><section className="classwork-modal" role="dialog" aria-modal="true" aria-labelledby="assignment-modal-title"><div className="classwork-modal-heading"><div><span className="section-kicker">TEACHER TOOLS</span><h2 id="assignment-modal-title">{editingAssignmentId ? 'Edit assignment' : 'Create an assignment'}</h2></div><button type="button" className="icon-button" aria-label="Close assignment form" disabled={busy} onClick={() => setAssignmentModalOpen(false)}>x</button></div><form ref={assignmentFormRef} className="panel material-form assignment-create-form" onSubmit={createAssignment}><div className="admin-heading"><div className="panel-mark"><ClipboardList size={17} /></div><div><span className="section-kicker">TEACHER TOOLS</span><h2>{editingAssignmentId ? 'Edit assignment' : 'Create an assignment'}</h2></div></div><div className="material-form-grid">
      <label>Title<input name="title" maxLength={180} required placeholder="Reading response" /></label>
      <label>Topic<select name="topic_id" defaultValue=""><option value="">No topic</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
      <label>Submission type<select name="submission_type" defaultValue="text_response"><option value="text_response">Text response</option><option value="file_upload">File upload</option><option value="link_submission">Web link</option><option value="any">Text, link, or file</option></select></label>
      <label>Maximum points<input name="max_points" type="number" min="0.01" max="999999.99" step="0.01" defaultValue="100" required /></label>
      <label>Available from<input name="assigned_at" type="datetime-local" defaultValue={toLocalInput(new Date())} required /></label>
      <label>Due date<input name="due_at" type="datetime-local" defaultValue={toLocalInput(new Date(Date.now() + 7 * 86400000))} required /></label>
      <label>Late work<select name="late_policy" defaultValue="mark_late"><option value="mark_late">Accept and mark late</option><option value="allow_late">Accept without a late mark</option><option value="reject_late">Do not accept late work</option></select></label>
      <label className="assignment-checkbox"><input name="allow_resubmission" type="checkbox" /> Allow students to resubmit</label>
    </div><label className="material-description-label">Instructions<textarea name="instructions" rows={3} maxLength={20000} placeholder="What should students do?" /></label><label className="material-description-label">Description (optional)<textarea name="description" rows={2} maxLength={5000} placeholder="Extra context" /></label>{assignmentPreview && <section className="assignment-student-preview" aria-label="Student assignment preview"><div className="assignment-preview-heading"><div><span className="section-kicker">STUDENT VIEW · PREVIEW ONLY</span><h3>{assignmentPreview.title}</h3><p>{assignmentPreview.topic} · {assignmentPreview.points} points</p></div><Button type="button" size="sm" variant="outline" onClick={() => setAssignmentPreview(null)}>Close preview</Button></div><div className="assignment-preview-dates"><span><strong>Available</strong>{assignmentPreview.assignedAt}</span><span><strong>Due</strong>{assignmentPreview.dueAt}</span></div>{assignmentPreview.instructions && <p className="assignment-preview-copy">{assignmentPreview.instructions}</p>}{assignmentPreview.description && <p className="assignment-preview-copy">{assignmentPreview.description}</p>}<div className="assignment-preview-rules"><span>Submit: {assignmentPreview.submissionType}</span><span>{assignmentPreview.latePolicy}</span>{assignmentPreview.allowResubmission && <span>Resubmissions are allowed</span>}</div></section>}<div className="material-form-actions"><Button type="button" variant="outline" disabled={busy} onClick={previewAssignment}><Eye size={14} /> Preview for students</Button>{(!editingAssignmentId || assignments.find(item => item.id === editingAssignmentId)?.published_at === null) && <Button type="submit" name="intent" value="draft" variant="outline" disabled={busy}>Save draft</Button>}<Button type="submit" name="intent" value="publish" disabled={busy}><Send size={14} /> {busy ? 'Saving...' : editingAssignmentId && assignments.find(item => item.id === editingAssignmentId)?.published_at !== null ? 'Save changes' : 'Publish assignment'}</Button>{editingAssignmentId && <Button type="button" variant="outline" disabled={busy} onClick={cancelAssignmentEdit}>Cancel</Button>}<span>Student file uploads are private · Max 25 MB</span></div></form></section></div>, document.body)}
    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading assignments...</p></div> : displayAssignments.length === 0 ? <div className="empty-state"><div className="empty-icon"><ClipboardList size={20} /></div><h2>{showDraftAssignments ? 'No saved drafts' : showArchived ? 'No archived assignments' : 'No assignments yet'}</h2><p>{canManage ? showDraftAssignments ? 'Save an assignment as a draft and it will appear here until you publish or discard it.' : 'Create an assignment above to get started.' : 'Your teacher has not published an assignment yet.'}</p></div> : <div className="assignment-layout"><nav className="assignment-list" aria-label="Assignments">{visibleAssignments.length === 0 ? <div className="assignment-search-empty"><Search size={17} /><strong>No matching assignments</strong><span>Try another search or clear it.</span><button type="button" onClick={() => { setAssignmentSearch(''); setSelected(displayAssignments[0]?.id ?? '') }}>Clear search</button></div> : visibleAssignments.map(assignment => { const assignmentSubmissions = submissions.filter(row => row.assignment_id === assignment.id); const count = assignmentSubmissions.length; const expectedStudents = roster.filter(person => enrolledByDeadline(person, assignment.due_at)); const enrolledCount = expectedStudents.filter(person => assignmentSubmissions.some(row => row.student_id === person.id)).length; const pending = assignmentSubmissions.filter(row => row.status === 'submitted').length; const ownSubmission = assignmentSubmissions.find(row => row.student_id === userId); const ownDraft = drafts[assignment.id]; const draftStarted = Boolean(ownDraft && (ownDraft.response_text.trim() || ownDraft.response_url.trim() || ownDraft.storage_path)); const scheduled = new Date(assignment.assigned_at).getTime() > clock; const overdue = new Date(assignment.due_at).getTime() < clock; const studentStatus = canManage ? null : ownSubmission?.status === 'returned' ? (assignment.allow_resubmission && (!overdue || assignment.late_policy !== 'reject_late') ? { label: 'Resubmission allowed', state: 'returned' } : { label: 'Returned', state: 'returned' }) : ownSubmission ? (assignment.allow_resubmission && (!overdue || assignment.late_policy !== 'reject_late') ? { label: 'Resubmission allowed', state: 'submitted' } : { label: 'Submitted', state: 'submitted' }) : draftStarted ? { label: 'Draft saved', state: 'draft' } : assignment.archived_at ? { label: 'Closed', state: 'closed' } : scheduled ? { label: 'Scheduled', state: 'scheduled' } : overdue && assignment.late_policy === 'reject_late' ? { label: 'Late work closed', state: 'closed' } : overdue ? { label: 'Overdue', state: 'overdue' } : { label: 'To do', state: 'open' }; return <button key={assignment.id} className={`assignment-list-item ${selected === assignment.id ? 'active' : ''}`} onClick={() => { if (editingAssignmentId) { assignmentFormRef.current?.reset(); setEditingAssignmentId(null) }; setSelected(assignment.id); setRosterFilter('all'); setError(''); setNotice('') }}><strong>{assignment.title}</strong><span>{canManage && scheduled && assignment.published_at !== null ? <>Opens {new Date(assignment.assigned_at).toLocaleString()} � </> : null}Due {new Date(assignment.due_at).toLocaleString()}</span><small>{canManage ? assignment.published_at === null ? 'Not published yet' : expectedStudents.length ? `${enrolledCount}/${expectedStudents.length} expected submitted · ${pending} to grade` : `${count} submissions` : `${assignment.max_points} points`}</small>{canManage && assignment.published_at === null && <span className="assignment-draft-badge">Draft · only you can see this</span>}{studentStatus && <span className={`assignment-student-status ${studentStatus.state}`}>{studentStatus.label}</span>}</button> })}</nav>
      {selectedAssignment && <article className="assignment-detail"><div className="assignment-detail-heading"><div><span className="section-kicker">{topics.find(topic => topic.id === selectedAssignment.topic_id)?.name ?? 'CLASS ASSIGNMENT'}</span><h3>{selectedAssignment.title}</h3></div><span className="classwork-count">{selectedAssignment.max_points} points</span></div>{canManage && <div className="assignment-detail-actions">{!selectedAssignment.archived_at && selectedSubmissions.length === 0 && <Button type="button" size="sm" variant="outline" onClick={() => startAssignmentEdit(selectedAssignment)}><Pencil size={14} /> Edit assignment</Button>}{selectedAssignment.published_at === null && <><Button type="button" size="sm" disabled={busy} onClick={() => void publishAssignmentDraft(selectedAssignment)}><Send size={14} /> Publish assignment</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAssignmentToDiscard(selectedAssignment)}>Discard draft</Button></>}<Button type="button" size="sm" variant="outline" onClick={() => duplicateAssignment(selectedAssignment)}><Copy size={14} /> Duplicate assignment</Button>{selectedAssignment.published_at !== null && <><Button type="button" size="sm" variant="outline" onClick={() => exportAssignmentRoster(selectedAssignment)}><Download size={14} /> Export roster CSV</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAssignmentToToggleArchive(selectedAssignment)}><Archive size={14} /> {selectedAssignment.archived_at ? 'Reopen for students' : 'Close to new submissions'}</Button></>}{selectedAssignment.archived_at && <span>Archived · student work and grades are preserved</span>}</div>}<div className="assignment-meta">{selectedAssignment.published_at === null && <span className="assignment-draft-badge">Draft · visible only to you</span>}<span>Available {new Date(selectedAssignment.assigned_at).toLocaleString()}</span><span>Due {new Date(selectedAssignment.due_at).toLocaleString()}</span><span>{selectedAssignment.late_policy === 'reject_late' ? 'Late work not accepted' : selectedAssignment.late_policy === 'mark_late' ? 'Late work marked late' : 'Late work accepted'}</span></div>{selectedAssignment.description && <p className="assignment-description">{selectedAssignment.description}</p>}{selectedAssignment.instructions && <div className="assignment-instructions">{selectedAssignment.instructions}</div>}
        {!canManage && <div className="assignment-student-work">{studentSubmission && <div className={`submission-status ${studentSubmission.status}`}><strong>{studentSubmission.status === 'returned' ? `Returned · ${studentSubmission.score}/${selectedAssignment.max_points} points` : 'Submitted'}</strong><span>Submitted {new Date(studentSubmission.submitted_at).toLocaleString()}{studentSubmission.is_late ? ' · Late' : ''}</span>{studentSubmission.feedback && <p>{studentSubmission.feedback}</p>}{studentSubmission.storage_path && <div className="assignment-submitted-file-actions">{canPreviewAssignmentFile(studentSubmission.file_name, studentSubmission.mime_type) && <button type="button" className="assignment-file-link" onClick={() => void previewAssignmentFile(studentSubmission.storage_path, studentSubmission.file_name, studentSubmission.mime_type)}><Eye size={13} /> Preview file</button>}<button type="button" className="assignment-file-link" onClick={() => void downloadSubmission(studentSubmission)}><Download size={13} /> Download {studentSubmission.file_name ?? 'submitted file'}</button></div>}{studentSubmission.response_url && <a className="assignment-file-link" href={studentSubmission.response_url} target="_blank" rel="noreferrer">Open your submitted link</a>}</div>}{selectedAssignment.archived_at ? <><p className="assignment-muted">This assignment is closed. Your previous submission and returned grade remain available above.</p>{drafts[selectedAssignment.id] && <button type="button" className="assignment-file-remove" disabled={draftSaveStates[selectedAssignment.id] === 'saving'} onClick={() => setResponseDraftToDiscard(selectedAssignment)}>Discard saved draft</button>}</> : selectedAssignment.late_policy === 'reject_late' && new Date(selectedAssignment.due_at).getTime() < clock ? <><p className="assignment-muted">{studentSubmission ? 'The due date has passed. Resubmissions are closed; your previous work and grade remain above.' : 'The due date has passed and late work is not accepted. Your saved draft remains private but cannot be submitted.'}</p>{drafts[selectedAssignment.id] && <button type="button" className="assignment-file-remove" disabled={draftSaveStates[selectedAssignment.id] === 'saving'} onClick={() => void discardAssignmentResponseDraft(selectedAssignment.id)}>Discard saved draft</button>}</> : studentSubmission && !selectedAssignment.allow_resubmission ? <p className="assignment-muted">{studentSubmission.status === 'returned' ? 'Your grade has been returned. Resubmissions are disabled for this assignment.' : 'Your work has been submitted. Resubmissions are disabled for this assignment.'}</p> : <form className="assignment-submit-form" onSubmit={event => void submitWork(event, selectedAssignment)}><h4>{studentSubmission ? 'Resubmit your work' : 'Your work'}</h4>{['text_response', 'any', 'link_submission', 'file_upload'].includes(selectedAssignment.submission_type) ? <p className="assignment-draft-note">Text, links, and selected files save privately as drafts until you submit.</p> : null}{draftSaveStates[selectedAssignment.id] && <div className={`assignment-draft-status ${draftSaveStates[selectedAssignment.id]}`} role="status"><span>{draftFileUploading[selectedAssignment.id] ? 'Uploading file...' : draftSaveStates[selectedAssignment.id] === 'saving' ? 'Saving your draft...' : draftSaveStates[selectedAssignment.id] === 'saved' ? 'Draft saved privately' : 'Draft could not save. Check your connection and retry.'}</span>{draftSaveStates[selectedAssignment.id] === 'error' && <button type="button" disabled={busy || draftFileUploading[selectedAssignment.id]} onClick={() => { const draft = draftsRef.current[selectedAssignment.id]; if (draft) void saveAssignmentDraft(draft) }}>Retry save</button>}</div>}{drafts[selectedAssignment.id] && <button type="button" className="assignment-file-remove" disabled={draftSaveStates[selectedAssignment.id] === 'saving'} onClick={() => void discardAssignmentResponseDraft(selectedAssignment.id)}>Discard saved draft</button>}{['text_response', 'any'].includes(selectedAssignment.submission_type) && <label>Text response<textarea name="response_text" rows={5} maxLength={20000} disabled={draftFileUploading[selectedAssignment.id]} value={drafts[selectedAssignment.id] ? drafts[selectedAssignment.id].response_text : studentSubmission?.response_text ?? ''} onChange={event => updateAssignmentDraft(selectedAssignment.id, 'response_text', event.target.value)} placeholder="Write your response" /></label>}{['link_submission', 'any'].includes(selectedAssignment.submission_type) && <label>Link<input name="response_url" type="url" disabled={draftFileUploading[selectedAssignment.id]} value={drafts[selectedAssignment.id] ? drafts[selectedAssignment.id].response_url : studentSubmission?.response_url ?? ''} onChange={event => updateAssignmentDraft(selectedAssignment.id, 'response_url', event.target.value)} placeholder="https://" /></label>}{['file_upload', 'any'].includes(selectedAssignment.submission_type) && <label>File upload<input name="submission_file" type="file" disabled={draftFileUploading[selectedAssignment.id]} accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx,.ppt,.pptx,.xls,.xlsx" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void saveAssignmentDraftFile(selectedAssignment, file) }} />{drafts[selectedAssignment.id]?.file_name && <small>Private draft file: {drafts[selectedAssignment.id].file_name} · {((drafts[selectedAssignment.id].size_bytes ?? 0) / 1024 / 1024).toFixed(1)} MB</small>}{studentSubmission?.file_name && <small>Previous submission: {studentSubmission.file_name}</small>}</label>}{drafts[selectedAssignment.id]?.storage_path && <div className="assignment-draft-file-actions">{canPreviewAssignmentFile(drafts[selectedAssignment.id].file_name, drafts[selectedAssignment.id].mime_type) && <button type="button" className="assignment-file-link" onClick={() => void previewAssignmentFile(drafts[selectedAssignment.id].storage_path, drafts[selectedAssignment.id].file_name, drafts[selectedAssignment.id].mime_type)}><Eye size={13} /> Preview saved file</button>}<button type="button" className="assignment-file-link" onClick={() => void downloadAssignmentDraftFile(selectedAssignment.id)}><Download size={13} /> Download saved file</button><button type="button" className="assignment-file-remove" disabled={draftSaveStates[selectedAssignment.id] === 'saving'} onClick={() => void removeAssignmentDraftFile(selectedAssignment.id)}><Trash2 size={13} /> Remove</button></div>}<Button disabled={busy || draftSaveStates[selectedAssignment.id] === 'saving' || draftFileUploading[selectedAssignment.id]}><FileUp size={14} /> {busy ? 'Submitting...' : 'Submit work'}</Button></form>}</div>}
        {canManage && selectedAssignment.published_at !== null && <div id={`assignment-${selectedAssignment.id}-submissions`} className="assignment-submissions"><h4>Submission progress <span>{selectedSubmissions.length} submitted</span></h4>{roster.length > 0 && <div className="assignment-roster-summary"><span>{submittedRosterCount} of {expectedRoster.length} expected students submitted</span><span>{pendingGrades} to grade</span><span>{assignmentPastDue ? `${missingStudents.length} missing` : `${notSubmittedStudents.length} not submitted yet`}</span></div>}{excludedAfterEnrollment.length > 0 && <p className="assignment-muted">{excludedAfterEnrollment.length} student{excludedAfterEnrollment.length === 1 ? ' joined' : 's joined'} after the due date. This assignment is excluded from their grade calculation, and they are not marked missing.</p>}{roster.length > 0 && <div className="assignment-roster-filters" role="group" aria-label="Filter students by submission status"><button type="button" aria-pressed={rosterFilter === 'all'} className={rosterFilter === 'all' ? 'active' : ''} onClick={() => setRosterFilter('all')}>All ({selectedSubmissions.length + displayedUnsubmittedStudents.length + unassignedAtEnrollment.length})</button><button type="button" aria-pressed={rosterFilter === 'needs_grading'} className={rosterFilter === 'needs_grading' ? 'active' : ''} onClick={() => setRosterFilter('needs_grading')}>To grade ({pendingGrades})</button><button type="button" aria-pressed={rosterFilter === 'returned'} className={rosterFilter === 'returned' ? 'active' : ''} onClick={() => setRosterFilter('returned')}>Returned ({selectedSubmissions.length - pendingGrades})</button><button type="button" aria-pressed={rosterFilter === 'missing'} className={rosterFilter === 'missing' ? 'active' : ''} onClick={() => setRosterFilter('missing')}>{assignmentPastDue ? 'Missing' : 'Not submitted yet'} ({displayedUnsubmittedStudents.length})</button></div>}{selectedSubmissions.length === 0 && roster.length === 0 ? <p className="assignment-muted">No enrolled students or submissions yet.</p> : <>{filteredSubmissions.map(submission => <article id={`assignment-submission-${submission.id}`} className="assignment-submission-card" key={submission.id}><div className="assignment-submission-person"><strong>{personName(submission.student_id)}</strong><span>{new Date(submission.submitted_at).toLocaleString()}{submission.is_late ? ' · Late' : ''}</span></div>{submission.response_text && <p className="assignment-response-text">{submission.response_text}</p>}{submission.response_url && <a href={submission.response_url} target="_blank" rel="noreferrer">Open submitted link</a>}{submission.storage_path && <div className="assignment-submitted-file-actions">{canPreviewAssignmentFile(submission.file_name, submission.mime_type) && <button type="button" className="assignment-file-link" onClick={() => void previewAssignmentFile(submission.storage_path, submission.file_name, submission.mime_type)}><Eye size={14} /> Preview file</button>}<button type="button" className="assignment-file-link" onClick={() => void downloadSubmission(submission)}><Download size={14} /> Download {submission.file_name ?? 'file'}</button></div>}<form className="assignment-grade-form" onSubmit={event => void returnGrade(event, submission, selectedAssignment)}><label>Score<input name="score" type="number" min="0" max={selectedAssignment.max_points} step="0.01" defaultValue={submission.score ?? ''} required /></label><label>Feedback<textarea name="feedback" rows={2} maxLength={10000} defaultValue={submission.feedback ?? ''} placeholder="Optional feedback for the student" /></label><Button size="sm" disabled={busy}><RotateCcw size={13} /> {submission.status === 'returned' ? 'Update returned grade' : 'Return grade'}</Button></form></article>)}{filteredSubmissions.length === 0 && !(showMissingStudents && displayedUnsubmittedStudents.length) && <p className="assignment-muted">No students match this filter.</p>}{showMissingStudents && displayedUnsubmittedStudents.map(person => <article className="assignment-submission-card assignment-submission-missing" key={person.id}><div className="assignment-submission-person"><strong>{personName(person.id)}</strong><span>{assignmentPastDue ? 'Past due · not submitted' : 'Not submitted yet'}</span></div></article>)}{rosterFilter === 'all' && unassignedAtEnrollment.map(person => <article className="assignment-submission-card assignment-submission-missing" key={`not-assigned-${person.id}`}><div className="assignment-submission-person"><strong>{personName(person.id)}</strong><span>Joined after the due date · not expected to submit</span></div></article>)}</>}</div>}
      </article>}</div>}
    {filePreview && createPortal(<div className="assignment-file-preview-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setFilePreview(null) }}><section className="assignment-file-preview" role="dialog" aria-modal="true" aria-label={`Preview ${filePreview.fileName}`}><header><strong title={filePreview.fileName}>{filePreview.fileName}</strong><div><a className="assignment-file-link" href={filePreview.url} target="_blank" rel="noreferrer">Open in new tab</a><a className="assignment-file-link" href={filePreview.url} download={filePreview.fileName}>Download</a><Button type="button" size="sm" variant="outline" onClick={() => setFilePreview(null)}>Close</Button></div></header>{filePreview.mimeType.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(filePreview.fileName) ? <div className="assignment-file-preview-image"><img src={filePreview.url} alt={filePreview.fileName} /></div> : <iframe title={filePreview.fileName} src={filePreview.url} />}</section></div>, document.body)}
    {assignmentToDiscard && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setAssignmentToDiscard(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-assignment-title"><div className="classwork-modal-heading"><div><span className="section-kicker">ASSIGNMENT DRAFT</span><h2 id="discard-assignment-title">Discard this draft?</h2></div><button type="button" className="icon-button" aria-label="Close discard assignment confirmation" disabled={busy} onClick={() => setAssignmentToDiscard(null)}>x</button></div><p><strong>{assignmentToDiscard.title}</strong> and its draft settings will be permanently deleted. Students cannot see drafts, and this action cannot be undone.</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setAssignmentToDiscard(null)}>Keep draft</Button><Button type="button" disabled={busy} onClick={() => void discardAssignmentDraft(assignmentToDiscard)}><Trash2 size={14} /> {busy ? 'Discarding...' : 'Discard draft'}</Button></div></section></div>, document.body)}
    {assignmentToToggleArchive && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setAssignmentToToggleArchive(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="assignment-archive-title"><div className="classwork-modal-heading"><div><span className="section-kicker">ASSIGNMENT CONTROLS</span><h2 id="assignment-archive-title">{assignmentToToggleArchive.archived_at ? 'Reopen this assignment?' : 'Close this assignment?'}</h2></div><button type="button" className="icon-button" aria-label="Close assignment confirmation" disabled={busy} onClick={() => setAssignmentToToggleArchive(null)}>x</button></div><p><strong>{assignmentToToggleArchive.title}</strong>{assignmentToToggleArchive.archived_at ? ' will be available to students again, subject to its original due date and late-work rules.' : ' will stop accepting student submissions. Existing submissions and grades will be kept.'}</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setAssignmentToToggleArchive(null)}>Cancel</Button><Button type="button" disabled={busy} onClick={() => void toggleArchive(assignmentToToggleArchive)}><Archive size={14} /> {busy ? 'Saving...' : assignmentToToggleArchive.archived_at ? 'Reopen assignment' : 'Close assignment'}</Button></div></section></div>, document.body)}
    {responseDraftToDiscard && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !discardingResponseDraft) setResponseDraftToDiscard(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-response-draft-title"><div className="classwork-modal-heading"><div><span className="section-kicker">YOUR ASSIGNMENT</span><h2 id="discard-response-draft-title">Discard saved work?</h2></div><button type="button" className="icon-button" aria-label="Close saved work confirmation" disabled={discardingResponseDraft} onClick={() => setResponseDraftToDiscard(null)}>x</button></div><p>Your saved response for <strong>{responseDraftToDiscard.title}</strong>{drafts[responseDraftToDiscard.id]?.file_name ? ` and its uploaded file (${drafts[responseDraftToDiscard.id].file_name})` : ''} will be deleted. You can start a new draft later.</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={discardingResponseDraft} onClick={() => setResponseDraftToDiscard(null)}>Keep my work</Button><Button type="button" disabled={discardingResponseDraft} onClick={() => void discardAssignmentResponseDraft(responseDraftToDiscard.id)}><Trash2 size={14} /> {discardingResponseDraft ? 'Discarding...' : 'Discard saved work'}</Button></div></section></div>, document.body)}
  </section>
}
