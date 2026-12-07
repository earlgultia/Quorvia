import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, LoaderCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Notification = {
  id: string
  class_id: string | null
  notification_type: 'announcement' | 'assignment' | 'assessment' | 'grade'
  title: string
  message: string
  created_at: string
  read_at: string | null
}

const typeLabels: Record<Notification['notification_type'], string> = {
  announcement: 'Class update',
  assignment: 'Assignment',
  assessment: 'Assessment',
  grade: 'Grade released',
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

export function NotificationsMenu({ userId }: { userId: string }) {
  const [items, setItems] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  const load = useCallback(async () => {
    if (!supabase) return
    setLoading(true)
    const { data, error } = await supabase.from('user_notifications')
      .select('id,class_id,notification_type,title,message,created_at,read_at')
      .eq('recipient_id', userId).order('created_at', { ascending: false }).limit(30)
    if (error) setLoadError('Notifications are unavailable. Confirm SQL step 26 has been applied.')
    else { setItems((data ?? []) as Notification[]); setLoadError('') }
    setLoading(false)
  }, [userId])

  useEffect(() => {
    void load()
    const interval = window.setInterval(() => void load(), 60_000)
    return () => window.clearInterval(interval)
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
    const { error } = await supabase.from('user_notifications').update({ read_at: now })
      .in('id', ids).eq('recipient_id', userId).is('read_at', null)
    if (!error) setItems(current => current.map(item => ids.includes(item.id) ? { ...item, read_at: now } : item))
    else setLoadError('Could not update notifications. Please try again.')
  }

  function openNotification(item: Notification) {
    if (!item.read_at) void markRead([item.id])
    setOpen(false)
    if (item.class_id) navigate(`/classes/${item.class_id}`)
    else navigate('/reports')
  }

  return <div className="notifications-root" ref={root}>
    <button className="notifications-trigger" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      aria-expanded={open} onClick={() => { setOpen(value => !value); if (!open) void load() }}>
      <Bell size={18} />{unread > 0 && <span className="notifications-count">{unread > 9 ? '9+' : unread}</span>}
    </button>
    {open && <section className="notifications-popover" aria-label="Notifications">
      <header className="notifications-heading"><div><strong>Notifications</strong><span>{unread ? `${unread} unread` : 'You’re all caught up'}</span></div>
        {unread > 0 && <button className="notifications-read-all" onClick={() => void markRead(items.filter(item => !item.read_at).map(item => item.id))}><CheckCheck size={15} />Read all</button>}
      </header>
      <div className="notifications-list">
        {loadError ? <div className="notifications-empty"><span className="notifications-empty-icon"><Bell size={19} /></span><strong>Could not load notifications</strong><span>{loadError}</span><button className="notifications-read-all" onClick={() => void load()}>Try again</button></div>
          : loading && items.length === 0 ? <div className="notifications-empty"><LoaderCircle className="notifications-spinner" size={19} />Loading notifications…</div>
          : items.length === 0 ? <div className="notifications-empty"><span className="notifications-empty-icon"><Bell size={19} /></span><strong>No notifications yet</strong><span>Class updates and released grades will show up here.</span></div>
            : items.map(item => <button key={item.id} className={`notification-item ${item.read_at ? '' : 'notification-unread'}`} onClick={() => openNotification(item)}>
              <span className={`notification-dot notification-dot-${item.notification_type}`} />
              <span className="notification-copy"><span className="notification-meta">{typeLabels[item.notification_type]}<time>{timeAgo(item.created_at)}</time></span><strong>{item.title}</strong><span>{item.message}</span></span>
            </button>)}
      </div>
      {items.length > 0 && <button className="notifications-footer" onClick={() => { setOpen(false); navigate('/reports') }}>View my records <span>→</span></button>}
    </section>}
  </div>
}
