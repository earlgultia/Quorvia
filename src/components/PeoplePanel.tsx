import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search, UserRound } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Person = { profile_id: string; role: 'teacher' | 'student' | 'super_admin'; first_name: string; middle_name: string; last_name: string; student_number: string | null; enrollment_status: string; enrolled_at: string | null }
export function PeoplePanel({ classId }: { classId: string }) {
  const [people, setPeople] = useState<Person[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    if (!supabase) return
    setError('')
    const { data, error: queryError } = await supabase.rpc('get_class_people', { target_class: classId })
    if (queryError) setError(queryError.message); else setPeople((data ?? []) as Person[])
    setLoading(false)
  }, [classId])
  useEffect(() => { void load() }, [load])
  const visible = useMemo(() => people.filter(person => `${person.first_name} ${person.middle_name} ${person.last_name} ${person.student_number ?? ''} ${person.role}`.toLowerCase().includes(search.trim().toLowerCase())), [people, search])
  return <section className="people-panel"><div className="classwork-header"><div><div className="eyebrow eyebrow-dark">PEOPLE</div><h2>Class members</h2><p>Look students up by the Student ID on their school ID.</p></div><div className="classwork-count">{people.filter(p => p.role === 'student' && p.enrollment_status === 'enrolled').length} students</div></div>{error && <div className="inline-error" role="alert">{error}</div>}<label className="people-search"><Search size={15} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by student name or ID" /></label>{loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading class members…</p></div> : visible.length === 0 ? <div className="empty-state"><div className="empty-icon"><UserRound size={20} /></div><h2>No class members found</h2><p>Try a different name or Student ID.</p></div> : <div className="people-list"><div className="people-list-heading"><span>STUDENT</span><span>STUDENT ID</span><span>STATUS</span><span>ENROLLED</span></div>{visible.map(person => <article className="people-row" key={person.profile_id}><div className="people-name"><div className="request-avatar"><UserRound size={15} /></div><div><strong>{[person.first_name,person.middle_name,person.last_name].filter(Boolean).join(' ') || 'Class member'}</strong><span>{person.role === 'teacher' ? 'Class teacher' : person.role === 'super_admin' ? 'Administrator' : 'Student'}</span></div></div><span className="people-student-id">{person.student_number ?? 'Not provided'}</span><span className={`people-status ${person.enrollment_status}`}>{person.enrollment_status}</span><span className="people-date">{person.enrolled_at ? new Date(person.enrolled_at).toLocaleDateString() : '—'}</span></article>)}</div>}</section>
}
