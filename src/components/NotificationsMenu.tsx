import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, LoaderCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Notification = {
  id: string
  recipient_id: string
  class_id: string | null
  notification_type: 'announcement' | 'assignment' | 'assessment' | 'grade' | 'submission' | 'enrollment'
  title: string
  message: string
  event_key: string
  created_at: string
  read_at: string | null
}

const typeLabels: Record<Notification['notification_type'], string> = {
  announcement: 'Class update',
  assignment: 'Assignment',
  assessment: 'Assessment',
  grade: 'Grade released',
  submission: 'Student submission',
  enrollment: 'Class enrollment',
}

function timeAgo(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return days < 7 ? `${days}d ago` : new Date(value).toLocaleDateString()
}

function isMissingRpc(error: { code?: string; message: string }) {
  return error.code === 'PGRST202' || error.code === '42883'
    || /could not find (?:the )?function|function .* does not exist/i.test(error.message)
}

export function NotificationsMenu({ userId, role }: { userId: string; role: 'teacher' | 'student' | 'super_admin' }) {
  const [items, setItems] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [olderError, setOlderError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [syncNotice, setSyncNotice] = useState('')
  const dueAssignmentSyncAvailable = useRef(true)
  const dueAssessmentSyncAvailable = useRef(true)
  const dueClassPostSyncAvailable = useRef(true)
  const lastDueSyncAt = useRef(0)
  const scheduledSyncInFlight = useRef<Promise<boolean> | null>(null)
  const loadSequence = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const openRef = useRef(open)
  const navigate = useNavigate()

  useEffect(() => { openRef.current = open }, [open])

  const load = useCallback(async (syncScheduledAlerts = false) => {
    const sequence = ++loadSequence.current
    if (!supabase) { setLoading(false); setLoadError('Quorvia is not connected to the school workspace.'); return }
    const client = supabase
    setLoading(true)
    try {
    const shouldSyncScheduledAlerts = role === 'student'
      && syncScheduledAlerts
      && !scheduledSyncInFlight.current
      && Date.now() - lastDueSyncAt.current >= 30_000
    if (shouldSyncScheduledAlerts) {
      // Avoid duplicate catch-up calls when Realtime connects as the initial
      // feed request is already running or when the user taps repeatedly.
      lastDueSyncAt.current = Date.now()
      scheduledSyncInFlight.current = (async () => {
        let syncFailed = false
        const syncs: Promise<void>[] = []
        if (dueAssignmentSyncAvailable.current) syncs.push((async () => {
          const { error } = await client.rpc('sync_due_assignment_notifications')
          if (error) {
            if (isMissingRpc(error)) dueAssignmentSyncAvailable.current = false
            else syncFailed = true
          }
        })())
        if (dueAssessmentSyncAvailable.current) syncs.push((async () => {
          const { error } = await client.rpc('sync_due_assessment_notifications')
          if (error) {
            if (isMissingRpc(error)) dueAssessmentSyncAvailable.current = false
            else syncFailed = true
          }
        })())
        if (dueClassPostSyncAvailable.current) syncs.push((async () => {
          const { error } = await client.rpc('sync_due_class_post_notifications')
          if (error) {
            if (isMissingRpc(error)) dueClassPostSyncAvailable.current = false
            else syncFailed = true
          }
        })())
        await Promise.all(syncs)
        return syncFailed
      })().catch(() => true)
    }
    if (role === 'student' && syncScheduledAlerts && scheduledSyncInFlight.current) {
      const syncTask = scheduledSyncInFlight.current
      const syncFailed = await syncTask
      if (scheduledSyncInFlight.current === syncTask) scheduledSyncInFlight.current = null
      if (sequence !== loadSequence.current) return
      const missingSteps = [
        !dueAssignmentSyncAvailable.current && '65 (assignments)',
        !dueAssessmentSyncAvailable.current && '67 (quizzes and exams)',
        !dueClassPostSyncAvailable.current && '80 (scheduled announcements)',
      ].filter(Boolean)
      setSyncNotice(missingSteps.length
        ? `Scheduled alerts could not sync. Confirm SQL step${missingSteps.length > 1 ? 's' : ''} ${missingSteps.join(' and ')} and your connection.`
        : syncFailed ? 'Scheduled alerts could not sync right now. They will retry when your connection is available.' : '')
    }
    const { data, error } = await client.from('user_notifications')
      .select('id,recipient_id,class_id,notification_type,title,message,event_key,created_at,read_at')
      .eq('recipient_id', userId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(30)
    if (sequence !== loadSequence.current) return
    if (error) setLoadError('Notifications are unavailable. Confirm SQL step 26 has been applied.')
    else { setItems((data ?? []) as Notification[]); setHasMore((data ?? []).length === 30); setOlderError(''); setLoadError('') }
    } catch (cause) {
      if (sequence === loadSequence.current) setLoadError(cause instanceof Error ? cause.message : 'Could not refresh notifications.')
    } finally {
      if (sequence === loadSequence.current) setLoading(false)
    }
  }, [role, userId])

  const retryScheduledSync = () => {
    if (loading || role !== 'student') return
    dueAssignmentSyncAvailable.current = true
    dueAssessmentSyncAvailable.current = true
    dueClassPostSyncAvailable.current = true
    lastDueSyncAt.current = 0
    setSyncNotice('')
    void load(true)
  }

  const loadOlder = useCallback(async () => {
    if (!supabase || !hasMore || loadingOlder) return
    const cursor = items[items.length - 1]
    if (!cursor) return
    const sequence = loadSequence.current
    setLoadingOlder(true)
    setOlderError('')
    try {
      const { data, error } = await supabase.from('user_notifications')
        .select('id,recipient_id,class_id,notification_type,title,message,event_key,created_at,read_at')
        .eq('recipient_id', userId)
        .or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(30)
      if (sequence !== loadSequence.current) return
      if (error) throw error
      const page = (data ?? []) as Notification[]
      setItems(current => {
        const knownIds = new Set(current.map(item => item.id))
        return [...current, ...page.filter(item => !knownIds.has(item.id))]
      })
      setHasMore(page.length === 30)
    } catch (cause) {
      if (sequence === loadSequence.current) setOlderError(cause instanceof Error ? cause.message : 'Could not load older notifications.')
    } finally {
      setLoadingOlder(false)
    }
  }, [hasMore, items, loadingOlder, userId])

  useEffect(() => {
    let initialLoadStarted = false
    let refreshTimer: number | undefined
    let initialLoadTimer: number | undefined
    const startInitialLoad = () => {
      if (initialLoadStarted) return
      initialLoadStarted = true
      window.clearTimeout(initialLoadTimer)
      void load(true)
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(refreshTimer)
      if (!initialLoadStarted) startInitialLoad()
      else refreshTimer = window.setTimeout(() => void load(true), 200)
    }
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && openRef.current) void load(true)
    }, 60_000)
    window.addEventListener('focus', refreshWhenVisible)
    window.addEventListener('pageshow', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    initialLoadTimer = window.setTimeout(() => {
      if (initialLoadStarted) return
      initialLoadStarted = true
      void load(true)
    }, 1_500)
    if (!supabase) return () => {
      window.clearInterval(interval)
      window.clearTimeout(refreshTimer)
      window.clearTimeout(initialLoadTimer)
      window.removeEventListener('focus', refreshWhenVisible)
      window.removeEventListener('pageshow', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
    const client = supabase
    const applyRealtimeRow = (row: Notification) => {
      if (row.recipient_id !== userId) return
      setItems(current => {
        const exists = current.some(item => item.id === row.id)
        return exists ? current.map(item => item.id === row.id ? row : item) : [row, ...current].slice(0, 30)
      })
    }
    const channel = client.channel(`notifications-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${userId}` }, payload => applyRealtimeRow(payload.new as Notification))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${userId}` }, payload => applyRealtimeRow(payload.new as Notification))
      .subscribe(status => {
        if (status !== 'SUBSCRIBED') return
        window.clearTimeout(initialLoadTimer)
        // Fetch after Realtime is ready so inserts cannot fall between the initial query and subscription.
        if (initialLoadStarted) void load(true)
        else {
          initialLoadStarted = true
          void load(true)
        }
      })
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(refreshTimer)
      window.clearTimeout(initialLoadTimer)
      window.removeEventListener('focus', refreshWhenVisible)
      window.removeEventListener('pageshow', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      void client.removeChannel(channel)
    }
  }, [load])

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const unread = items.filter(item => !item.read_at).length

  async function markRead(ids: string[]) {
    if (!supabase || ids.length === 0) return
    const now = new Date().toISOString()
    try {
      const { error } = await supabase.from('user_notifications').update({ read_at: now })
        .in('id', ids).eq('recipient_id', userId).is('read_at', null)
      if (error) throw error
      setItems(current => current.map(item => ids.includes(item.id) ? { ...item, read_at: now } : item))
      setActionError('')
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Could not update notifications. Please try again.')
    }
  }

  async function markAllRead() {
    if (!supabase || unread === 0) return
    const now = new Date().toISOString()
    try {
      const { data, error } = await supabase.from('user_notifications').update({ read_at: now })
        .eq('recipient_id', userId).is('read_at', null).select('id')
      if (error) throw error
      const updatedIds = new Set((data ?? []).map(row => row.id))
      setItems(current => current.map(item => updatedIds.has(item.id) ? { ...item, read_at: now } : item))
      setActionError('')
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Could not update notifications. Please try again.')
    }
  }

  async function openNotification(item: Notification) {
    if (!item.read_at) void markRead([item.id])
    setOpen(false)
    if (item.event_key.startsWith('enrollment-request:') && item.class_id) {
      const requestId = item.event_key.split(':')[1]
      navigate(`/classes/${item.class_id}?tab=people&request=${encodeURIComponent(requestId)}`)
      return
    }
    if (item.event_key.startsWith('enrollment:')) {
      const status = item.event_key.split(':')[2]
      if (status === 'enrolled' && item.class_id) navigate(`/classes/${item.class_id}`)
      else navigate(item.class_id ? `/classes?tab=requests&focus=${encodeURIComponent(item.class_id)}` : '/classes?tab=requests')
      return
    }
    if (item.event_key.startsWith('post:') && item.class_id) {
      const postId = item.event_key.slice('post:'.length)
      navigate(`/classes/${item.class_id}?tab=stream&post=${encodeURIComponent(postId)}`)
      return
    }
    if (item.event_key.startsWith('exam-code:') || item.event_key.startsWith('exam-request-declined:')) {
      navigate('/take-exam')
      return
    }
    if (item.class_id) {
      if (item.event_key.startsWith('exam-request:')) {
        const requestId = item.event_key.split(':')[1]
        if (supabase && requestId) {
          try {
            const { data: request } = await supabase.from('missed_exam_requests').select('quiz_id').eq('id', requestId).maybeSingle()
            if (request?.quiz_id) {
              const { data: quiz } = await supabase.from('quizzes').select('archived_at').eq('id', request.quiz_id).maybeSingle()
              navigate(`/classes/${item.class_id}?tab=classwork&focus=exam-request&request=${encodeURIComponent(requestId)}${quiz?.archived_at ? '&archived=true' : ''}`)
              return
            }
          } catch {
            // Fall back to the active classwork route when request metadata is unreachable.
          }
        }
        navigate(`/classes/${item.class_id}?tab=classwork&focus=exam-request&request=${encodeURIComponent(requestId)}`)
        return
      }
      if (item.event_key.startsWith('assessment-lock:')) {
        // SQL step 83 appends the flag count to this key, so only the first
        // segment after the prefix is the attempt UUID.
        const attemptId = item.event_key.split(':')[1]
        if (supabase && attemptId) {
          try {
            const { data: attempt } = await supabase.from('quiz_attempts').select('quiz_id').eq('id', attemptId).maybeSingle()
            if (attempt?.quiz_id) {
              const { data: quiz } = await supabase.from('quizzes').select('archived_at').eq('id', attempt.quiz_id).maybeSingle()
              navigate(`/classes/${item.class_id}?tab=classwork&focus=quiz-review&quiz=${encodeURIComponent(attempt.quiz_id)}&attempt=${encodeURIComponent(attemptId)}${quiz?.archived_at ? '&archived=true' : ''}`)
              return
            }
          } catch {
            // Fall back to the class attempt link when review metadata is unreachable.
          }
        }
        navigate(`/classes/${item.class_id}?tab=classwork&focus=quiz-submission&attempt=${encodeURIComponent(attemptId)}`)
        return
      }
      if (item.event_key.startsWith('live-class:')) {
        const sessionId = item.event_key.slice('live-class:'.length)
        navigate(`/classes/${item.class_id}?tab=live&session=${encodeURIComponent(sessionId)}`)
        return
      }
      if (item.event_key.startsWith('material:')) {
        const materialId = item.event_key.split(':')[1]
        navigate(`/classes/${item.class_id}?tab=classwork&focus=material-published&material=${encodeURIComponent(materialId)}`)
        return
      }
      if (item.event_key.startsWith('attendance-session:') || item.event_key.startsWith('attendance-result:')) {
        const sessionId = item.event_key.split(':')[1]
        navigate(`/classes/${item.class_id}?tab=attendance&attendanceSession=${encodeURIComponent(sessionId)}`)
        return
      }
      const isAnswerReview = item.event_key.startsWith('assessment-review:')
      const isAssignmentReturn = item.event_key.startsWith('assignment-return:')
      const isAssignmentPublished = item.event_key.startsWith('assignment:')
      const isAssessmentPublished = item.event_key.startsWith('assessment:')
      const focus = item.event_key.startsWith('assignment-submission:') ? 'assignment-submission'
        : item.event_key.startsWith('assessment-submission:') ? 'quiz-submission'
          : isAssignmentReturn ? 'assignment-return'
            : isAnswerReview ? 'quiz-review'
              : isAssignmentPublished ? 'assignment-published'
                : isAssessmentPublished ? 'assessment-published' : ''
      const opensClasswork = item.notification_type === 'submission' || item.notification_type === 'assignment' || item.notification_type === 'assessment'
      const submissionId = focus === 'assignment-submission' || focus === 'assignment-return' ? item.event_key.split(':')[1] : ''
      const attemptId = focus === 'quiz-submission' ? item.event_key.split(':')[1] : ''
      const assignmentId = focus === 'assignment-published' ? item.event_key.split(':')[1] : ''
      const quizId = focus === 'assessment-published' ? item.event_key.split(':')[1] : ''
      const target = submissionId ? `&submission=${encodeURIComponent(submissionId)}`
        : attemptId ? `&attempt=${encodeURIComponent(attemptId)}`
          : assignmentId ? `&assignment=${encodeURIComponent(assignmentId)}`
            : quizId ? `&quiz=${encodeURIComponent(quizId)}` : ''
      const query = opensClasswork ? `?tab=classwork${focus ? `&focus=${focus}${target}` : ''}` : item.notification_type === 'grade' ? '?tab=grades' : ''
      const gradeKey = item.notification_type === 'grade' ? item.event_key.split(':').slice(2).join(':') : ''
      const gradeQuery = item.notification_type === 'grade' ? `?tab=grades&focus=grade-published&published=${encodeURIComponent(gradeKey)}` : ''
      navigate(`/classes/${item.class_id}${gradeQuery || query}`)
    }
    else navigate('/reports')
  }

  return <div className="notifications-root" ref={root}>
    <button type="button" className="notifications-trigger" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      aria-expanded={open} aria-controls="notifications-panel" onClick={() => { setOpen(value => !value); if (!open) void load(true) }}>
      <Bell size={18} />{unread > 0 && <span className="notifications-count">{unread > 9 ? '9+' : unread}</span>}
    </button>
    {open && <section id="notifications-panel" className="notifications-popover" role="region" aria-label="Notifications">
      <header className="notifications-heading"><div><strong>Notifications</strong><span>{unread ? `${unread} unread` : 'You’re all caught up'}</span></div>
        {unread > 0 && <button className="notifications-read-all" onClick={() => void markAllRead()}><CheckCheck size={15} />Read all</button>}
      </header>
      {syncNotice && <p className="notifications-sync-notice" role="status"><span>{syncNotice}</span><button type="button" disabled={loading} onClick={retryScheduledSync}>Retry</button></p>}
      {actionError && <p className="notifications-sync-notice" role="alert">{actionError}</p>}
      <div className="notifications-list">
        {loadError ? <div className="notifications-empty"><span className="notifications-empty-icon"><Bell size={19} /></span><strong>Could not load notifications</strong><span>{loadError}</span><button className="notifications-read-all" onClick={() => void load(true)}>Try again</button></div>
          : loading && items.length === 0 ? <div className="notifications-empty"><LoaderCircle className="notifications-spinner" size={19} />Loading notifications…</div>
          : items.length === 0 ? <div className="notifications-empty"><span className="notifications-empty-icon"><Bell size={19} /></span><strong>No notifications yet</strong><span>{role === 'teacher' ? 'Student submissions and class updates will show up here.' : 'Class updates and released grades will show up here.'}</span></div>
            : items.map(item => <button key={item.id} className={`notification-item ${item.read_at ? '' : 'notification-unread'}`} onClick={() => openNotification(item)}>
              <span className={`notification-dot notification-dot-${item.notification_type}`} />
              <span className="notification-copy"><span className="notification-meta">{item.event_key.startsWith('live-class:') ? 'Live class' : item.event_key.startsWith('attendance-result:') ? 'Attendance result' : item.event_key.startsWith('attendance-session:') ? 'Attendance' : item.event_key.startsWith('material:') ? 'Class material' : typeLabels[item.notification_type]}<time>{timeAgo(item.created_at)}</time></span><strong>{item.title}</strong><span>{item.message}</span></span>
            </button>)}
        {olderError && <p className="notifications-older-error" role="alert">{olderError}</p>}
        {hasMore && <button type="button" className="notifications-load-older" disabled={loadingOlder} onClick={() => void loadOlder()}>{loadingOlder ? <><LoaderCircle className="notifications-spinner" size={15} /> Loading older alerts…</> : 'Load older notifications'}</button>}
      </div>
      {items.length > 0 && <button className="notifications-footer" onClick={() => { setOpen(false); navigate(role === 'teacher' ? '/classes' : role === 'super_admin' ? '/admin/users' : '/reports') }}>{role === 'teacher' ? 'View my classes' : role === 'super_admin' ? 'View admin workspace' : 'View my records'} <span>→</span></button>}
    </section>}
  </div>
}
