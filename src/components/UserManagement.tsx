import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileUp, Plus, RefreshCw, Search, ShieldCheck, UserRound, UserRoundX } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'

type AppRole = 'super_admin' | 'teacher' | 'student'
export type UserManagementView = 'all' | 'teachers' | 'students' | 'admins' | 'invitations'
type ProfileRow = { id: string; role: AppRole; first_name: string; middle_name: string; last_name: string; student_number: string | null; is_active: boolean; created_at: string }
const roles: AppRole[] = ['student', 'teacher', 'super_admin']
const inviteSchema = z.object({ first_name: z.string().trim().min(1).max(80), last_name: z.string().trim().min(1).max(80), email: z.email(), role: z.literal('teacher') })
type InviteValues = z.infer<typeof inviteSchema>
type BulkInviteRow = InviteValues & { line: number; issue?: string; sent?: boolean }
const functionsErrorMessage = async (error: unknown) => {
  const fallback = error instanceof Error ? error.message : 'Teacher invitation failed.'
  if (!error || typeof error !== 'object' || !('context' in error)) return fallback
  const context = error.context
  if (!(context instanceof Response)) return fallback
  try {
    const payload = await context.clone().json() as { error?: unknown; message?: unknown }
    const serverMessage = typeof payload.error === 'string' ? payload.error : typeof payload.message === 'string' ? payload.message : ''
    if (/database error saving new user/i.test(serverMessage)) {
      return 'Supabase rejected the new teacher profile. Re-run SQL step 09 (supabase/09_student_identity.sql), then redeploy the invite-user Edge Function.'
    }
    if (context.status === 404 || /requested function was not found/i.test(serverMessage)) {
      return 'Teacher invitations are not deployed to this Supabase project yet. Run: supabase functions deploy invite-user. Then set APP_ORIGIN to this website’s exact origin and try again.'
    }
    if (serverMessage.trim()) return serverMessage
  } catch { /* Keep the SDK message when the function response is not JSON. */ }
  if (context.status === 404) return 'Teacher invitations are not deployed to this Supabase project yet. Run: supabase functions deploy invite-user. Then set APP_ORIGIN to this website’s exact origin and try again.'
  return fallback
}
const csvCell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
const parseCsv = (source: string) => {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (char === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++ }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell.trim()); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[i + 1] === '\n') i++
      row.push(cell.trim()); if (row.some(value => value)) rows.push(row)
      row = []; cell = ''
    } else cell += char
  }
  if (quoted) throw new Error('The CSV has an unclosed quotation mark.')
  row.push(cell.trim()); if (row.some(value => value)) rows.push(row)
  return rows
}
export function UserManagement({ currentUserId, view = 'all' }: { currentUserId: string; view?: UserManagementView }) {
  const [users, setUsers] = useState<ProfileRow[]>([])
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState('')
  const [bulkRows, setBulkRows] = useState<BulkInviteRow[]>([])
  const [bulkReport, setBulkReport] = useState('')
  const loadSequence = useRef(0)
  const inviteForm = useForm<InviteValues>({ resolver: zodResolver(inviteSchema), defaultValues: { first_name: '', last_name: '', email: '', role: 'teacher' } })
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    setError('')
    try {
      if (!supabase) throw new Error('Quorvia is not connected to the school workspace.')
      const { data, error: queryError } = await supabase.from('profiles').select('id,role,first_name,middle_name,last_name,student_number,is_active,created_at').order('created_at', { ascending: false })
      if (sequence !== loadSequence.current) return
      if (queryError) setError(queryError.message); else setUsers((data ?? []) as ProfileRow[])
    } catch (cause) {
      if (sequence === loadSequence.current) setError(cause instanceof Error ? cause.message : 'Could not load user accounts.')
    }
  }, [])
  useEffect(() => { if (view !== 'invitations') void load() }, [load, view])
  const visibleUsers = useMemo(() => users.filter(user => {
    const needle = search.trim().toLowerCase()
    const matches = !needle || `${user.first_name} ${user.last_name} ${user.student_number ?? ''} ${user.role}`.toLowerCase().includes(needle)
    const selectedRole = view === 'admins' ? 'super_admin' : view === 'all' || view === 'invitations' ? roleFilter : view.slice(0, -1) as AppRole
    return matches && (selectedRole === 'all' || user.role === selectedRole)
  }), [users, search, roleFilter, view])
  const changeAccess = async (user: ProfileRow, nextRole: AppRole, nextActive: boolean) => {
    if (!supabase) return
    setBusyId(user.id); setError(''); setNotice('')
    const { error: rpcError } = await supabase.rpc('admin_set_profile_access', { target_user: user.id, next_role: nextRole, next_active: nextActive })
    setBusyId('')
    if (rpcError) setError(rpcError.message); else { setNotice('Account access updated.'); await load() }
  }
  const sendInvite = inviteForm.handleSubmit(async values => {
    if (!supabase) return
    setBusyId('invite'); setError(''); setNotice('')
    try {
      const { error: inviteError } = await supabase.functions.invoke('invite-user', { body: values })
      setBusyId('')
      if (inviteError) setError(await functionsErrorMessage(inviteError))
      else { setNotice(`Invitation sent to ${values.email}. Ask the teacher to open the email, set a password, and then sign in.`); inviteForm.reset(); if (view !== 'invitations') await load() }
    } catch (cause) {
      setBusyId('')
      setError(await functionsErrorMessage(cause))
    }
  })
  const loadInviteCsv = async (file?: File) => {
    setBulkRows([]); setBulkReport(''); setError('')
    if (!file) return
    if (file.size > 1024 * 1024) { setError('CSV files must be smaller than 1 MB.'); return }
    try {
      const records = parseCsv((await file.text()).replace(/^\uFEFF/, ''))
      if (records.length < 2) throw new Error('Add a header and at least one teacher row to the CSV.')
      const headers = records[0].map(value => value.toLowerCase().replaceAll(' ', '_'))
      const firstIndex = headers.indexOf('first_name'), lastIndex = headers.indexOf('last_name'), emailIndex = headers.indexOf('email')
      if ([firstIndex, lastIndex, emailIndex].some(index => index < 0)) throw new Error('CSV headers must include first_name, last_name, and email.')
      if (records.length - 1 > 100) throw new Error('Import up to 100 teacher invitations per CSV.')
      const seen = new Set<string>()
      const rows = records.slice(1).map((record, index): BulkInviteRow => {
        const values = { first_name: record[firstIndex] ?? '', last_name: record[lastIndex] ?? '', email: (record[emailIndex] ?? '').toLowerCase(), role: 'teacher' as const }
        const parsed = inviteSchema.safeParse(values)
        const duplicate = seen.has(values.email)
        seen.add(values.email)
        return { ...values, line: index + 2, issue: duplicate ? 'Duplicate email in this file.' : parsed.success ? undefined : parsed.error.issues[0]?.message ?? 'Check this row.' }
      })
      setBulkRows(rows)
      if (!rows.some(row => !row.issue)) setBulkReport('No valid rows to import. Review the issues shown below.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not read this CSV file.') }
  }
  const importTeacherCsv = async () => {
    if (!supabase) return
    const pending = bulkRows.filter(row => !row.issue && !row.sent)
    if (!pending.length) return
    setBusyId('bulk'); setError(''); setBulkReport(`Sending 0 of ${pending.length} invitations…`)
    let sent = 0
    for (const row of pending) {
      let inviteMessage = ''
      try {
        const { error: inviteError } = await supabase.functions.invoke('invite-user', { body: { first_name: row.first_name, last_name: row.last_name, email: row.email, role: 'teacher' } })
        inviteMessage = inviteError ? await functionsErrorMessage(inviteError) : ''
      } catch (cause) { inviteMessage = cause instanceof Error ? cause.message : 'Invitation request failed.' }
      if (!inviteMessage) {
        sent++
        setBulkRows(previous => previous.map(item => item.line === row.line ? { ...item, sent: true } : item))
      } else setBulkRows(previous => previous.map(item => item.line === row.line ? { ...item, issue: inviteMessage } : item))
      setBulkReport(`Sent ${sent} of ${pending.length} invitations…`)
    }
    setBusyId('')
    setBulkReport(`Finished: ${sent} invitation${sent === 1 ? '' : 's'} sent. ${pending.length - sent} row${pending.length - sent === 1 ? '' : 's'} need review.`)
    if (sent && view !== 'invitations') await load()
  }
  const downloadInviteTemplate = () => {
    const blob = new Blob(['first_name,last_name,email\r\nJordan,Lee,jordan.lee@school.edu\r\n'], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'quorvia-teacher-invites-template.csv'; link.click(); URL.revokeObjectURL(url)
  }
  const exportCsv = () => {
    const rows = [['first_name','middle_name','last_name','student_number','role','active','created_at'], ...visibleUsers.map(u => [u.first_name,u.middle_name,u.last_name,u.student_number ?? '',u.role,u.is_active,u.created_at])]
    const blob = new Blob([rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'quorvia-users.csv'; link.click(); URL.revokeObjectURL(url)
  }
  return <section className="panel user-management"><div className="admin-heading"><div className="panel-mark"><ShieldCheck size={18} /></div><div><span className="section-kicker">ACCOUNT ACCESS</span><h2>{view === 'invitations' ? 'Invite teachers' : view === 'teachers' ? 'Teacher accounts' : view === 'students' ? 'Student accounts' : view === 'admins' ? 'Super-admin accounts' : 'User accounts'}</h2></div><div className="user-toolbar">{view !== 'invitations' && <Button variant="outline" size="sm" onClick={exportCsv} disabled={!visibleUsers.length}><Download size={13} /> Export CSV</Button>}{view !== 'invitations' && <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw size={13} /></Button>}</div></div>{(view === 'all' || view === 'invitations') && <><form className="invite-form" onSubmit={sendInvite}><label>First name<Input {...inviteForm.register('first_name')} placeholder="Jordan" /></label><label>Last name<Input {...inviteForm.register('last_name')} placeholder="Lee" /></label><label>Email<Input type="email" {...inviteForm.register('email')} placeholder="name@school.edu" /></label><label>Role<select {...inviteForm.register('role')}><option value="teacher">Teacher</option></select></label><Button disabled={busyId === 'invite' || busyId === 'bulk'}><Plus size={14} /> {busyId === 'invite' ? 'Sending…' : 'Invite account'}</Button>{Object.values(inviteForm.formState.errors)[0]?.message && <span className="field-error">{String(Object.values(inviteForm.formState.errors)[0]?.message)}</span>}</form><p className="user-management-note">Invite teacher accounts here. Students create their own accounts from the sign-up page.</p><details className="bulk-invite"><summary><FileUp size={16} /><span><strong>Invite teachers from CSV</strong><small>Upload a CSV to preview and send multiple invitations.</small></span></summary><div className="bulk-invite-body"><div className="bulk-invite-help"><span>Required columns: <code>first_name</code>, <code>last_name</code>, <code>email</code>. Maximum 100 rows.</span><button type="button" className="text-button" onClick={downloadInviteTemplate}>Download CSV template</button></div><label className="bulk-file-input">Choose CSV file<input type="file" accept=".csv,text/csv" disabled={busyId === 'bulk'} onChange={event => void loadInviteCsv(event.target.files?.[0])} /></label>{bulkRows.length > 0 && <><div className="bulk-invite-summary">{bulkRows.filter(row => !row.issue).length} ready - {bulkRows.filter(row => row.issue).length} need review - {bulkRows.filter(row => row.sent).length} sent</div><div className="bulk-invite-preview"><div className="bulk-invite-preview-head"><span>ROW</span><span>TEACHER</span><span>EMAIL</span><span>STATUS</span></div>{bulkRows.map(row => <div className="bulk-invite-preview-row" key={row.line}><span>{row.line}</span><strong>{row.first_name} {row.last_name}</strong><span>{row.email}</span><span className={row.sent ? 'bulk-sent' : row.issue ? 'bulk-issue' : 'bulk-ready'}>{row.sent ? 'Sent' : row.issue || 'Ready'}</span></div>)}</div><Button disabled={busyId === 'bulk' || !bulkRows.some(row => !row.issue && !row.sent)} onClick={() => void importTeacherCsv()}><FileUp size={14} /> {busyId === 'bulk' ? bulkReport : 'Send valid invitations'}</Button></>}{bulkReport && <div className="form-success" role="status">{bulkReport}</div>}</div></details></>}{error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}{view !== 'invitations' && <><div className="user-filters"><label className="user-search"><Search size={15} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or student number" /></label>{view === 'all' && <select value={roleFilter} onChange={e => setRoleFilter(e.target.value as 'all' | AppRole)}><option value="all">All roles</option>{roles.map(role => <option key={role} value={role}>{role.replace('_',' ')}</option>)}</select>}</div><div className="user-list-head"><span>ACCOUNT</span><span>ROLE</span><span>STATUS</span><span>ACTIONS</span></div><div className="user-list">{visibleUsers.length === 0 ? <div className="admin-empty">No accounts match this search.</div> : visibleUsers.map(user => <div className="user-row" key={user.id}><div className="user-person"><div className="request-avatar"><UserRound size={15} /></div><div><strong>{[user.first_name,user.middle_name,user.last_name].filter(Boolean).join(' ') || 'Unnamed account'}{user.id === currentUserId && <small>YOU</small>}</strong><span>{user.role === 'student' ? (user.student_number || 'Student ID missing') : `Joined ${new Date(user.created_at).toLocaleDateString()}`}</span>{user.role === 'student' && <StudentIdEditor user={user} onSaved={load} onError={setError} />}</div></div><select aria-label={`Role for ${user.first_name} ${user.last_name}`} value={user.role} disabled={busyId === user.id || user.id === currentUserId} onChange={e => void changeAccess(user,e.target.value as AppRole,user.is_active)}>{roles.map(role => <option key={role} value={role}>{role.replace('_',' ')}</option>)}</select><span className={user.is_active ? 'user-active' : 'user-inactive'}>{user.is_active ? 'Active' : 'Inactive'}</span><Button variant={user.is_active ? 'outline' : 'secondary'} size="sm" disabled={busyId === user.id || user.id === currentUserId} onClick={() => void changeAccess(user,user.role,!user.is_active)}>{user.is_active ? <><UserRoundX size={13} /> Deactivate</> : 'Activate'}</Button></div>)}</div><div className="user-list-footer">Showing {visibleUsers.length} of {users.length} accounts</div></>}</section>
}





function StudentIdEditor({ user, onSaved, onError }: { user: ProfileRow; onSaved: () => Promise<void>; onError: (message: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(user.student_number ?? '')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!supabase) return
    setBusy(true); onError('')
    const { error } = await supabase.rpc('admin_set_student_number', { target_user: user.id, entered_student_id: value })
    setBusy(false)
    if (error) onError(error.message)
    else { setEditing(false); await onSaved() }
  }
  if (!editing) return <button className="student-id-edit-button" onClick={() => { setValue(user.student_number ?? ''); setEditing(true) }}>{user.student_number?.startsWith('LEGACY-') ? 'Replace temporary ID' : 'Edit Student ID'}</button>
  return <div className="student-id-edit"><input value={value} maxLength={50} aria-label="Student ID" onChange={event => setValue(event.target.value)} /><Button size="sm" disabled={busy || !value.trim()} onClick={() => void save()}>{busy ? 'Saving' : 'Save ID'}</Button><button className="text-button" disabled={busy} onClick={() => setEditing(false)}>Cancel</button></div>
}

