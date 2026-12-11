import { useEffect, useState } from 'react'
import { ArrowRight, GraduationCap, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { Navigate, NavLink, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { AdminSectionPage } from './AdminSectionPage'
import { UserManagement, type UserManagementView } from './UserManagement'

const destinations: { view: UserManagementView; label: string; detail: string; icon: typeof Users }[] = [
  { view: 'teachers', label: 'Teachers', detail: 'View and manage teacher accounts.', icon: Users },
  { view: 'students', label: 'Students', detail: 'Manage student accounts and school IDs.', icon: GraduationCap },
  { view: 'admins', label: 'Super admins', detail: 'Review administrator access.', icon: ShieldCheck },
  { view: 'invitations', label: 'Invite teachers', detail: 'Send a single or bulk teacher invitation.', icon: UserPlus },
]

export function AdminUsersHome() {
  const [counts, setCounts] = useState({ teachers: 0, students: 0, admins: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const loadCounts = async () => {
      try {
        if (!supabase) throw new Error('Quorvia is not connected to the school workspace.')
        const [teachers, students, admins] = await Promise.all([
          supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'teacher'),
          supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
          supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'super_admin'),
        ])
        if (!active) return
        const failed = [teachers, students, admins].find(result => result.error)
        if (failed?.error) setError(failed.error.message)
        else { setCounts({ teachers: teachers.count ?? 0, students: students.count ?? 0, admins: admins.count ?? 0 }); setError('') }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load account totals.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadCounts()
    return () => { active = false }
  }, [])
  return <AdminSectionPage title="User accounts" description="Choose a specific account group or manage teacher invitations.">
    {error && <div className="inline-error" role="alert">Could not load account totals: {error}</div>}
    <div className="admin-user-destinations">{destinations.map(({ view, label, detail, icon: Icon }) => <NavLink key={view} to={`/admin/users/${view}`} className="admin-user-destination"><span className="admin-user-destination-icon"><Icon size={20} /></span><span className="admin-user-destination-copy"><strong>{label}</strong><small>{detail}</small></span><b>{view === 'teachers' ? loading ? '…' : counts.teachers : view === 'students' ? loading ? '…' : counts.students : view === 'admins' ? loading ? '…' : counts.admins : <UserPlus size={17} />}</b><ArrowRight size={16} /></NavLink>)}</div>
  </AdminSectionPage>
}

export function AdminUsersSection({ currentUserId }: { currentUserId: string }) {
  const location = useLocation()
  const view = location.pathname.split('/').at(-1) as UserManagementView
  if (!['teachers', 'students', 'admins', 'invitations'].includes(view)) return <Navigate to="/admin/users" replace />
  const detail: Record<UserManagementView, { title: string; description: string }> = {
    all: { title: 'User accounts', description: 'Review and manage accounts.' },
    teachers: { title: 'Teacher accounts', description: 'Search staff accounts and update role or access status.' },
    students: { title: 'Student accounts', description: 'Search student accounts and update their school ID or access status.' },
    admins: { title: 'Super-admin accounts', description: 'Review administrator accounts and manage access carefully.' },
    invitations: { title: 'Invite teachers', description: 'Send an individual invitation or import a teacher invitation list.' },
  }
  const page = detail[view] ?? detail.all
  return <AdminSectionPage title={page.title} description={page.description}>
    <nav className="admin-user-section-nav" aria-label="User account pages">
      <NavLink to="/admin/users" end>Account groups</NavLink>
      <NavLink to="/admin/users/teachers">Teachers</NavLink>
      <NavLink to="/admin/users/students">Students</NavLink>
      <NavLink to="/admin/users/admins">Super admins</NavLink>
      <NavLink to="/admin/users/invitations">Invite teachers</NavLink>
    </nav>
    <UserManagement key={view} currentUserId={currentUserId} view={view} />
  </AdminSectionPage>
}
