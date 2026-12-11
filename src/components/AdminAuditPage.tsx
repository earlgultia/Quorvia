import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ClipboardList, LoaderCircle, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'

type AuditLog = {
  id: string
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  details: Record<string, unknown>
  created_at: string
  actor_name?: string
}

function prettyLabel(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase())
}

export function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [search, setSearch] = useState('')
  const [actionFilter, setActionFilter] = useState('all')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState('')
  const offset = useRef(0)
  const requestSequence = useRef(0)
  const loadingMoreRef = useRef(false)

  const loadPage = useCallback(async (reset = false) => {
    if (!supabase) { setLoading(false); setError('Quorvia is not connected to the school workspace.'); return }
    if (!reset && loadingMoreRef.current) return
    const sequence = ++requestSequence.current
    if (reset) {
      setLoading(true); setError(''); offset.current = 0
      loadingMoreRef.current = false; setLoadingMore(false)
    } else { loadingMoreRef.current = true; setLoadingMore(true) }
    const start = reset ? 0 : offset.current
    try {
      const { data, error: requestError } = await supabase.from('audit_logs')
        .select('id,actor_id,action,entity_type,entity_id,details,created_at')
        .order('created_at', { ascending: false }).range(start, start + 99)
      if (sequence !== requestSequence.current) return
      if (requestError) throw requestError
      const page = (data ?? []) as AuditLog[]
      const actorIds = [...new Set(page.map(row => row.actor_id).filter((id): id is string => Boolean(id)))]
      const actors = actorIds.length
        ? await supabase.from('profiles').select('id,first_name,last_name').in('id', actorIds)
        : { data: [], error: null }
      if (sequence !== requestSequence.current) return
      if (actors.error) setError(actors.error.message)
      else if (reset) setError('')
      const names = new Map((actors.data ?? []).map(actor => [actor.id, [actor.first_name, actor.last_name].filter(Boolean).join(' ')]))
      const enriched = page.map(row => ({ ...row, actor_name: row.actor_id ? names.get(row.actor_id) || 'Account unavailable' : 'System' }))
      setLogs(current => reset ? enriched : [...current, ...enriched])
      offset.current = start + page.length
      setHasMore(page.length === 100)
    } catch (cause) {
      if (sequence === requestSequence.current) setError(cause instanceof Error ? cause.message : 'Could not load the audit history.')
    } finally {
      if (sequence === requestSequence.current) {
        setLoading(false); setLoadingMore(false); loadingMoreRef.current = false
      }
    }
  }, [])

  useEffect(() => { void loadPage(true) }, [loadPage])

  const actions = useMemo(() => [...new Set(logs.map(row => row.action))].sort(), [logs])
  const filtered = useMemo(() => logs.filter(row => {
    if (actionFilter !== 'all' && row.action !== actionFilter) return false
    const searchable = `${row.actor_name} ${row.actor_id} ${row.action} ${row.entity_type} ${row.entity_id} ${JSON.stringify(row.details)}`.toLowerCase()
    return searchable.includes(search.trim().toLowerCase())
  }), [logs, actionFilter, search])

  return <div className="page-content admin-audit-page">
    <header className="admin-audit-heading"><div><span className="section-kicker">SUPER ADMIN WORKSPACE</span><h1>Audit log</h1><p>Review administrative changes and security-sensitive actions recorded by Quorvia.</p></div><span className="admin-audit-mark"><ShieldCheck size={21} /></span></header>
    {error && <div className="inline-error" role="alert">{error}{error.includes('audit_logs') && <span> Apply SQL step 6 from the supabase folder to enable the audit log.</span>}</div>}
    <section className="admin-audit-panel">
      <div className="admin-audit-toolbar"><label className="admin-audit-search"><Search size={15} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search actions, accounts, or details" /></label><label className="admin-audit-filter"><span>Action</span><select value={actionFilter} onChange={event => setActionFilter(event.target.value)}><option value="all">All actions</option>{actions.map(action => <option key={action} value={action}>{prettyLabel(action)}</option>)}</select></label><button type="button" className="admin-audit-refresh" disabled={loading} onClick={() => void loadPage(true)}><RefreshCw size={14} /> Refresh</button></div>
      <div className="admin-audit-list-heading"><div><span className="section-kicker">RECENT ACTIVITY</span><h2>Recorded actions</h2></div><span>{filtered.length} shown · {logs.length} loaded</span></div>
      {loading ? <div className="admin-audit-empty"><LoaderCircle className="admin-audit-spinner" size={20} />Loading audit history…</div>
        : filtered.length === 0 ? <div className="admin-audit-empty"><span className="admin-audit-empty-mark"><ClipboardList size={19} /></span><strong>{logs.length ? 'No matching actions' : 'No audit records yet'}</strong><span>{logs.length ? 'Try a different search or action filter.' : 'Administrative actions will appear here as they are recorded.'}</span></div>
          : <div className="admin-audit-list">{filtered.map(log => <article className="admin-audit-row" key={log.id}>
            <div className="admin-audit-icon"><ClipboardList size={16} /></div><div className="admin-audit-content"><div className="admin-audit-meta"><span>{prettyLabel(log.action)}</span><time>{new Date(log.created_at).toLocaleString()}</time></div><strong>{prettyLabel(log.entity_type)}{log.entity_id ? <small> · {log.entity_id}</small> : ''}</strong><span className="admin-audit-actor">By {log.actor_name}</span>{expanded === log.id && <pre className="admin-audit-details">{JSON.stringify(log.details ?? {}, null, 2)}</pre>}</div><button type="button" className={`admin-audit-expand ${expanded === log.id ? 'is-open' : ''}`} aria-label={`${expanded === log.id ? 'Hide' : 'Show'} details for ${log.action}`} aria-expanded={expanded === log.id} onClick={() => setExpanded(current => current === log.id ? null : log.id)}><ChevronDown size={17} /></button>
          </article>)}</div>}
      {!loading && hasMore && <button className="admin-audit-load-more" type="button" disabled={loadingMore} onClick={() => void loadPage()}>{loadingMore ? 'Loading…' : 'Load more'}</button>}
    </section>
  </div>
}
