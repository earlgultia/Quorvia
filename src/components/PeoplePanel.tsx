import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Search, UserRound, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'

type Person = {
  profile_id: string
  role: 'teacher' | 'student' | 'super_admin'
  first_name: string
  middle_name: string
  last_name: string
  student_number: string | null
  enrollment_status: string
  enrolled_at: string | null
  enrollment_id?: string
  requested_at?: string | null
}

export function PeoplePanel({ classId, canManage = false }: { classId: string; canManage?: boolean }) {
  const [people, setPeople] = useState<Person[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    setError('')
    const { data, error: queryError } = await supabase.rpc('get_class_people', { target_class: classId })
    if (queryError) {
      setError(queryError.message)
      setLoading(false)
      return
    }

    let rows = (data ?? []) as Person[]
    if (canManage) {
      const { data: enrollmentRows, error: enrollmentError } = await supabase.from('class_enrollments')
        .select('id,student_id,requested_at').eq('class_id', classId).eq('status', 'pending')
      if (enrollmentError) setError(enrollmentError.message)
      else {
        const pendingByStudent = new Map((enrollmentRows ?? []).map(row => [row.student_id, row]))
        rows = rows.map(person => {
          const request = pendingByStudent.get(person.profile_id)
          return request ? { ...person, enrollment_id: request.id, requested_at: request.requested_at } : person
        })
      }
    }
    setPeople(rows)
    setLoading(false)
  }, [canManage, classId])

  useEffect(() => {
    void load()
    if (!supabase || !canManage) return
    const client = supabase
    const channel = client.channel(`class-people-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_enrollments', filter: `class_id=eq.${classId}` }, () => void load())
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [canManage, classId, load])

  const matching = useMemo(() => people.filter(person =>
    `${person.first_name} ${person.middle_name} ${person.last_name} ${person.student_number ?? ''} ${person.role}`
      .toLowerCase().includes(search.trim().toLowerCase())), [people, search])
  const pending = canManage ? matching.filter(person => person.enrollment_status === 'pending') : []
  const roster = matching.filter(person => person.enrollment_status !== 'pending')
  const studentCount = people.filter(person => person.role === 'student' && person.enrollment_status === 'enrolled').length

  const reviewRequest = async (person: Person, approve: boolean) => {
    if (!supabase || !person.enrollment_id) return
    setReviewing(person.enrollment_id)
    setError('')
    setNotice('')
    const { error: reviewError } = await supabase.rpc('admin_review_enrollment', {
      target_enrollment: person.enrollment_id,
      approve,
    })
    setReviewing(null)
    if (reviewError) setError(reviewError.message)
    else {
      setNotice(approve ? `${person.first_name}'s enrollment was approved.` : `${person.first_name}'s request was declined.`)
      await load()
    }
  }

  const personName = (person: Person) => [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ') || 'Student'

  return <section className="people-panel">
    <div className="classwork-header">
      <div><div className="eyebrow eyebrow-dark">PEOPLE</div><h2>Class members</h2><p>Look students up by the Student ID on their school ID.</p></div>
      <div className="classwork-count">{studentCount} students</div>
    </div>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    <label className="people-search"><Search size={15} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by student name or ID" /></label>

    {canManage && !loading && <section className="people-requests" aria-labelledby="people-requests-title">
      <header><div><span className="section-kicker">ENROLLMENT</span><h3 id="people-requests-title">Requests to join</h3></div><span className="request-count">{pending.length}</span></header>
      {pending.length === 0 ? <p className="people-requests-empty">No pending requests. Share your class code with students to invite them.</p> : <div className="people-request-list">{pending.map(person => <article className="people-request-row" key={person.enrollment_id ?? person.profile_id}>
        <div className="request-avatar"><UserRound size={15} /></div>
        <div className="people-request-copy"><strong>{personName(person)}</strong><span>Student ID: {person.student_number ?? 'Not provided'}</span><small>Requested {person.requested_at ? new Date(person.requested_at).toLocaleDateString() : 'recently'}</small></div>
        <div className="people-request-actions"><Button size="sm" disabled={reviewing !== null} onClick={() => void reviewRequest(person, true)}><Check size={13} /> Approve</Button><Button size="sm" variant="outline" disabled={reviewing !== null} onClick={() => void reviewRequest(person, false)}><X size={13} /> Decline</Button></div>
      </article>)}</div>}
    </section>}

    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading class members...</p></div>
      : roster.length === 0 ? <div className="empty-state"><div className="empty-icon"><UserRound size={20} /></div><h2>{search ? 'No class members found' : 'No students enrolled yet'}</h2><p>{search ? 'Try a different name or Student ID.' : canManage ? 'Share the class enrollment code. Requests that need approval will appear above.' : 'Your teacher has not added students to this class yet.'}</p></div>
        : <div className="people-list"><div className="people-list-heading"><span>STUDENT</span><span>STUDENT ID</span><span>STATUS</span><span>ENROLLED</span></div>{roster.map(person => <article className="people-row" key={person.profile_id}>
          <div className="people-name"><div className="request-avatar"><UserRound size={15} /></div><div><strong>{personName(person)}</strong><span>{person.role === 'teacher' ? 'Class teacher' : person.role === 'super_admin' ? 'Administrator' : 'Student'}</span></div></div>
          <span className="people-student-id">{person.student_number ?? 'Not provided'}</span><span className={`people-status ${person.enrollment_status}`}>{person.enrollment_status}</span><span className="people-date">{person.enrolled_at ? new Date(person.enrolled_at).toLocaleDateString() : '—'}</span>
        </article>)}</div>}
  </section>
}
