import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Download, RefreshCw, Search, UserRound, UserRoundX, X } from 'lucide-react'
import { createPortal } from 'react-dom'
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

export function PeoplePanel({ classId, canManage = false, focusEnrollmentId = null }: { classId: string; canManage?: boolean; focusEnrollmentId?: string | null }) {
  const [people, setPeople] = useState<Person[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [pendingRemoval, setPendingRemoval] = useState<Person | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const loadSequence = useRef(0)
  const focusedEnrollment = useRef('')

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const isLatest = () => sequence === loadSequence.current
    setRefreshing(true)
    if (!supabase) { setLoading(false); setRefreshing(false); setError('Quorvia is not connected to the school workspace.'); return }
    setError('')
    try {
      const [peopleResult, enrollmentResult] = await Promise.all([
        supabase.rpc('get_class_people', { target_class: classId }),
        canManage
          ? supabase.from('class_enrollments').select('id,student_id,requested_at,status')
            .eq('class_id', classId).in('status', ['pending', 'enrolled'])
          : Promise.resolve(null),
      ])
      if (!isLatest()) return
      const { data, error: queryError } = peopleResult
      if (queryError) { setError(queryError.code === 'PGRST202' || queryError.code === '42883'
        ? 'Class member lists are not set up yet. Apply Supabase SQL step 10.'
        : 'Could not refresh class members. Check your connection and try again.'); return }

      let rows = (data ?? []) as Person[]
      if (canManage) {
        const enrollmentRows = enrollmentResult?.data
        const enrollmentError = enrollmentResult?.error
        if (enrollmentError) setError('Enrollment actions could not be loaded. Refresh the People tab before reviewing requests.')
        else {
          const enrollmentByStudent = new Map((enrollmentRows ?? []).map(row => [row.student_id, row]))
          rows = rows.map(person => {
            const enrollment = enrollmentByStudent.get(person.profile_id)
            return enrollment ? { ...person, enrollment_id: enrollment.id, requested_at: enrollment.requested_at } : person
          })
        }
      }
      setPeople(rows)
    } catch {
      if (isLatest()) setError('Could not load class members. Check your connection and refresh the People tab.')
    } finally {
      if (isLatest()) { setLoading(false); setRefreshing(false) }
    }
  }, [canManage, classId])

  useEffect(() => {
    void load()
    let refreshTimer: number | undefined
    const refreshWhenVisible = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => void load(), 250)
    }
    window.addEventListener('focus', refreshWhenVisible)
    window.addEventListener('pageshow', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    const client = supabase
    const channel = client && canManage
      ? client.channel(`class-people-${classId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'class_enrollments', filter: `class_id=eq.${classId}` }, () => void load())
        .subscribe()
      : null
    return () => {
      loadSequence.current += 1
      window.clearTimeout(refreshTimer)
      window.removeEventListener('focus', refreshWhenVisible)
      window.removeEventListener('pageshow', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      if (channel && client) void client.removeChannel(channel)
    }
  }, [canManage, classId, load])

  const matching = useMemo(() => people.filter(person =>
    `${person.first_name} ${person.middle_name} ${person.last_name} ${person.student_number ?? ''} ${person.role}`
      .toLowerCase().includes(search.trim().toLowerCase())), [people, search])
  const pending = canManage ? matching.filter(person => person.enrollment_status === 'pending') : []
  const roster = matching.filter(person => person.enrollment_status !== 'pending')
  const studentCount = people.filter(person => person.role === 'student' && person.enrollment_status === 'enrolled').length

  const exportRoster = () => {
    const enrolledStudents = people.filter(person => person.role === 'student' && person.enrollment_status === 'enrolled')
    if (enrolledStudents.length === 0) return
    const csvCell = (value: string | null) => {
      let safeValue = value ?? ''
      if (/^[\t\r ]*[=+\-@]/.test(safeValue)) safeValue = `'${safeValue}`
      return `"${safeValue.replace(/"/g, '""')}"`
    }
    const rows = [
      ['Student ID', 'First name', 'Middle name', 'Last name', 'Status', 'Enrolled date'],
      ...enrolledStudents.map(person => [
        person.student_number,
        person.first_name,
        person.middle_name,
        person.last_name,
        'Enrolled',
        person.enrolled_at ? new Date(person.enrolled_at).toISOString().slice(0, 10) : '',
      ]),
    ]
    const csv = `\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`
    const objectUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const downloadLink = document.createElement('a')
    downloadLink.href = objectUrl
    downloadLink.download = `quorvia-class-roster-${classId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.csv`
    downloadLink.click()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
    setNotice(`${enrolledStudents.length} ${enrolledStudents.length === 1 ? 'student' : 'students'} exported.`)
  }

  useEffect(() => {
    if (!focusEnrollmentId || loading || focusedEnrollment.current === focusEnrollmentId) return
    focusedEnrollment.current = focusEnrollmentId
    const target = document.getElementById(`enrollment-request-${focusEnrollmentId}`)
    if (!target) return
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    target.focus({ preventScroll: true })
  }, [focusEnrollmentId, loading, pending])
  useEffect(() => {
    if (!pendingRemoval || reviewing) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPendingRemoval(null)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [pendingRemoval, reviewing])

  const reviewRequest = async (person: Person, approve: boolean) => {
    if (!supabase || !person || !person.enrollment_id) return
    setReviewing(person.enrollment_id)
    setError('')
    setNotice('')
    try {
      const { error: reviewError } = await supabase.rpc('admin_review_enrollment', {
        target_enrollment: person.enrollment_id,
        approve,
      })
      if (reviewError) setError(reviewError.code === 'PGRST202' || reviewError.code === '42883'
        ? 'Teacher enrollment review is not set up yet. Apply Supabase SQL step 37.'
        : reviewError.code === '42501'
          ? 'Only the assigned teacher can review requests for this class.'
          : reviewError.code === '23514' || reviewError.code === '22023'
            ? 'This request was already reviewed or is no longer available. Refresh the People tab.'
            : 'The enrollment request could not be updated. Check your connection and try again.')
      else {
        setNotice(approve ? `${person.first_name}'s enrollment was approved.` : `${person.first_name}'s request was declined.`)
        await load()
      }
    } catch {
      setError('The enrollment request could not be updated. Check your connection and try again.')
    } finally { setReviewing(null) }
  }

  const personName = (person: Person) => [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ') || 'Student'

  const removeStudent = (person: Person) => setPendingRemoval(person)

  const confirmRemoveStudent = async () => {
    const person = pendingRemoval
    if (!supabase || !person || !person.enrollment_id) return
    const name = personName(person)
    setReviewing(person.enrollment_id)
    setError('')
    setNotice('')
    try {
      const { error: removeError } = await supabase.rpc('teacher_remove_class_student', { target_enrollment: person.enrollment_id })
      if (removeError) setError(removeError.code === 'PGRST202' || removeError.code === '42883'
        ? 'Student removal is not set up yet. Apply Supabase SQL step 73.'
        : removeError.code === '42501'
          ? 'Only the assigned teacher can remove students from this class.'
          : removeError.code === '23514' || removeError.code === '22023'
            ? 'This student is no longer enrolled. Refresh the People tab.'
            : 'The student could not be removed. Check your connection and try again.')
      else { setNotice(`${name} was removed from this class.`); setPendingRemoval(null); await load() }
    } catch {
      setError('The student could not be removed. Check your connection and try again.')
    } finally { setReviewing(null) }
  }

  return <section className="people-panel">
    <div className="classwork-header">
      <div><div className="eyebrow eyebrow-dark">PEOPLE</div><h2>Class members</h2><p>Look students up by the Student ID on their school ID.</p></div>
      <div className="people-header-actions"><Button type="button" size="sm" variant="outline" className="people-refresh-button" disabled={loading || refreshing || reviewing !== null} onClick={() => void load()}><RefreshCw size={14} className={refreshing ? 'people-refreshing' : ''} />{refreshing ? 'Refreshing' : 'Refresh'}</Button>{canManage && <Button type="button" size="sm" variant="outline" className="people-export-button" disabled={loading || studentCount === 0} onClick={exportRoster}><Download size={14} /> Export roster</Button>}<div className="classwork-count">{studentCount} students</div></div>
    </div>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    <label className="people-search"><Search size={15} /><input type="search" aria-label="Search class members by student name or ID" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by student name or ID" /></label>

    {canManage && !loading && <section className="people-requests" aria-labelledby="people-requests-title">
      <header><div><span className="section-kicker">ENROLLMENT</span><h3 id="people-requests-title">Requests to join</h3></div><span className="request-count">{pending.length}</span></header>
      {pending.length === 0 ? <p className="people-requests-empty">No pending requests. Share your class code with students to invite them.</p> : <div className="people-request-list">{pending.map(person => <article id={person.enrollment_id ? `enrollment-request-${person.enrollment_id}` : undefined} tabIndex={-1} className={`people-request-row ${focusEnrollmentId === person.enrollment_id ? 'people-request-focus' : ''}`} key={person.enrollment_id ?? person.profile_id}>
        <div className="request-avatar"><UserRound size={15} /></div>
        <div className="people-request-copy"><strong>{personName(person)}</strong><span>Student ID: {person.student_number ?? 'Not provided'}</span><small>Requested {person.requested_at ? new Date(person.requested_at).toLocaleDateString() : 'recently'}</small></div>
        <div className="people-request-actions"><Button size="sm" disabled={reviewing !== null || !person.enrollment_id} onClick={() => void reviewRequest(person, true)}><Check size={13} /> Approve</Button><Button size="sm" variant="outline" disabled={reviewing !== null || !person.enrollment_id} onClick={() => void reviewRequest(person, false)}><X size={13} /> Decline</Button></div>
      </article>)}</div>}
    </section>}

    {loading ? <div className="empty-state"><div className="loading-mark" /><p>Loading class members...</p></div>
      : roster.length === 0 ? <div className="empty-state"><div className="empty-icon"><UserRound size={20} /></div><h2>{search.trim() ? 'No class members found' : 'No students enrolled yet'}</h2><p>{search.trim() ? 'Try a different name or Student ID, or clear your search.' : canManage ? 'Share the class enrollment code. Requests that need approval will appear above.' : 'Your teacher has not added students to this class yet.'}</p>{search.trim() && <Button type="button" variant="outline" size="sm" onClick={() => setSearch('')}>Clear search</Button>}</div>
        : <div className={`people-list ${canManage ? 'is-manageable' : ''}`}><div className="people-list-heading"><span>STUDENT</span><span>STUDENT ID</span><span>STATUS</span><span>ENROLLED</span>{canManage && <span>ACTION</span>}</div>{roster.map(person => <article className="people-row" key={person.profile_id}>
          <div className="people-name"><div className="request-avatar"><UserRound size={15} /></div><div><strong>{personName(person)}</strong><span>{person.role === 'teacher' ? 'Class teacher' : person.role === 'super_admin' ? 'Administrator' : 'Student'}</span></div></div>
          <span className="people-student-id"><small className="people-field-label">Student ID</small><span className="people-field-value">{person.student_number ?? 'Not provided'}</span></span><span className={`people-status ${person.enrollment_status}`}><small className="people-field-label">Status</small><span className="people-field-value">{person.enrollment_status}</span></span><span className="people-date"><small className="people-field-label">Enrolled</small><span className="people-field-value">{person.enrolled_at ? new Date(person.enrolled_at).toLocaleDateString() : '—'}</span></span>
          {canManage && person.role === 'student' && person.enrollment_status === 'enrolled' && <Button className="people-remove-action" size="sm" variant="outline" disabled={reviewing !== null || !person.enrollment_id} onClick={() => void removeStudent(person)}><UserRoundX size={13} /> Remove</Button>}
        </article>)}</div>}
    {pendingRemoval && createPortal(<div className="classwork-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !reviewing) setPendingRemoval(null) }}><section className="classwork-modal classwork-remove-student-dialog" role="alertdialog" aria-modal="true" aria-labelledby="remove-student-title"><div className="classwork-modal-heading"><div><span className="section-kicker">CLASS ENROLLMENT</span><h2 id="remove-student-title">Remove this student?</h2></div><button type="button" className="icon-button" aria-label="Close remove student confirmation" disabled={reviewing !== null} onClick={() => setPendingRemoval(null)}>×</button></div><p><strong>{personName(pendingRemoval)}</strong> will lose access to this class. Their account and previous classwork records will remain.</p><div className="classwork-remove-student-actions"><Button type="button" variant="outline" disabled={reviewing !== null} onClick={() => setPendingRemoval(null)}>Keep student</Button><Button type="button" disabled={reviewing !== null} onClick={() => void confirmRemoveStudent()}><UserRoundX size={14} /> {reviewing ? 'Removing…' : 'Remove from class'}</Button></div></section></div>, document.body)}
  </section>
}
