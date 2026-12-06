import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Plus, RefreshCw, Search, ShieldCheck, UserRound, UserRoundX } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'

type AppRole = 'super_admin' | 'teacher' | 'student'
type ProfileRow = { id: string; role: AppRole; first_name: string; middle_name: string; last_name: string; student_number: string | null; is_active: boolean; created_at: string }
const roles: AppRole[] = ['student', 'teacher', 'super_admin']
const inviteSchema = z.object({ first_name: z.string().trim().min(1).max(80), last_name: z.string().trim().min(1).max(80), email: z.email(), role: z.literal('teacher') })
type InviteValues = z.infer<typeof inviteSchema>
const csvCell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
export function UserManagement({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<ProfileRow[]>([])
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState('')
  const inviteForm = useForm<InviteValues>({ resolver: zodResolver(inviteSchema), defaultValues: { first_name: '', last_name: '', email: '', role: 'teacher' } })
  const load = useCallback(async () => {
    if (!supabase) return
    setError('')
    const { data, error: queryError } = await supabase.from('profiles').select('id,role,first_name,middle_name,last_name,student_number,is_active,created_at').order('created_at', { ascending: false })
    if (queryError) setError(queryError.message); else setUsers((data ?? []) as ProfileRow[])
  }, [])
  useEffect(() => { void load() }, [load])
  const visibleUsers = useMemo(() => users.filter(user => {
    const needle = search.trim().toLowerCase()
    const matches = !needle || `${user.first_name} ${user.last_name} ${user.student_number ?? ''} ${user.role}`.toLowerCase().includes(needle)
    return matches && (roleFilter === 'all' || user.role === roleFilter)
  }), [users, search, roleFilter])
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
    const { error: inviteError } = await supabase.functions.invoke('invite-user', { body: values })
    setBusyId('')
    if (inviteError) setError(inviteError.message)
    else { setNotice(`Invitation sent to ${values.email}.`); inviteForm.reset(); await load() }
  })
  const exportCsv = () => {
    const rows = [['first_name','middle_name','last_name','student_number','role','active','created_at'], ...visibleUsers.map(u => [u.first_name,u.middle_name,u.last_name,u.student_number ?? '',u.role,u.is_active,u.created_at])]
    const blob = new Blob([rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'quorvia-users.csv'; link.click(); URL.revokeObjectURL(url)
  }
  return <section className="panel user-management"><div className="admin-heading"><div className="panel-mark"><ShieldCheck size={18} /></div><div><span className="section-kicker">ACCOUNT ACCESS</span><h2>Teacher accounts & users</h2></div><div className="user-toolbar"><Button variant="outline" size="sm" onClick={exportCsv} disabled={!visibleUsers.length}><Download size={13} /> Export CSV</Button><Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw size={13} /></Button></div></div><form className="invite-form" onSubmit={sendInvite}><label>First name<Input {...inviteForm.register('first_name')} placeholder="Jordan" /></label><label>Last name<Input {...inviteForm.register('last_name')} placeholder="Lee" /></label><label>Email<Input type="email" {...inviteForm.register('email')} placeholder="name@school.edu" /></label><label>Role<select {...inviteForm.register('role')}><option value="teacher">Teacher</option></select></label><Button disabled={busyId === 'invite'}><Plus size={14} /> {busyId === 'invite' ? 'Sending…' : 'Invite account'}</Button>{Object.values(inviteForm.formState.errors)[0]?.message && <span className="field-error">{String(Object.values(inviteForm.formState.errors)[0]?.message)}</span>}</form><p className="user-management-note">Invite teacher accounts here. Students create their own accounts from the sign-up page.</p>{error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}<div className="user-filters"><label className="user-search"><Search size={15} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or student number" /></label><select value={roleFilter} onChange={e => setRoleFilter(e.target.value as 'all' | AppRole)}><option value="all">All roles</option>{roles.map(role => <option key={role} value={role}>{role.replace('_',' ')}</option>)}</select></div><div className="user-list-head"><span>ACCOUNT</span><span>ROLE</span><span>STATUS</span><span>ACTIONS</span></div><div className="user-list">{visibleUsers.length === 0 ? <div className="admin-empty">No accounts match this search.</div> : visibleUsers.map(user => <div className="user-row" key={user.id}><div className="user-person"><div className="request-avatar"><UserRound size={15} /></div><div><strong>{[user.first_name,user.middle_name,user.last_name].filter(Boolean).join(' ') || 'Unnamed account'}{user.id === currentUserId && <small>YOU</small>}</strong><span>{user.role === 'student' ? (user.student_number || 'Student ID missing') : `Joined ${new Date(user.created_at).toLocaleDateString()}`}</span>{user.role === 'student' && <StudentIdEditor user={user} onSaved={load} onError={setError} />}</div></div><select aria-label={`Role for ${user.first_name} ${user.last_name}`} value={user.role} disabled={busyId === user.id || user.id === currentUserId} onChange={e => void changeAccess(user,e.target.value as AppRole,user.is_active)}>{roles.map(role => <option key={role} value={role}>{role.replace('_',' ')}</option>)}</select><span className={user.is_active ? 'user-active' : 'user-inactive'}>{user.is_active ? 'Active' : 'Inactive'}</span><Button variant={user.is_active ? 'outline' : 'secondary'} size="sm" disabled={busyId === user.id || user.id === currentUserId} onClick={() => void changeAccess(user,user.role,!user.is_active)}>{user.is_active ? <><UserRoundX size={13} /> Deactivate</> : 'Activate'}</Button></div>)}</div><div className="user-list-footer">Showing {visibleUsers.length} of {users.length} accounts</div></section>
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

