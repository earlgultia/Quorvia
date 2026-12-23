import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useRef } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, BookOpen, CalendarCheck2, Edit3, GraduationCap, MessageCircle, Pin, Plus, RefreshCw, Search, Send, Trash2, Users, Video } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Tabs } from './ui/tabs'
import { findFirstWebUrl, LinkPreviewCard } from './LinkPreviewCard'
const ClassworkPanel = lazy(() => import('./ClassworkPanel').then(module => ({ default: module.ClassworkPanel })))
const PeoplePanel = lazy(() => import('./PeoplePanel').then(module => ({ default: module.PeoplePanel })))
const AttendancePanel = lazy(() => import('./AttendancePanel').then(module => ({ default: module.AttendancePanel })))
const GradebookPanel = lazy(() => import('./GradebookPanel').then(module => ({ default: module.GradebookPanel })))
const ClassLiveCall = lazy(() => import('./ClassLiveCall').then(module => ({ default: module.ClassLiveCall })))



type Props = { userId: string; role: 'super_admin' | 'teacher' | 'student' }
type Topic = { id: string; name: string; position: number }
type ClassItem = { id: string; name: string; section: string | null; room: string | null }
type Post = { id: string; class_id: string; topic_id: string | null; author_id: string; title: string; content: string; post_type: 'announcement' | 'reminder'; is_pinned: boolean; published_at: string; created_at: string; updated_at: string }
type Comment = { id: string; post_id: string; author_id: string; content: string; created_at: string }
type ProfileRow = { id: string; first_name: string; last_name: string }
const postSchema = z.object({ title: z.string().trim().min(1).max(180), content: z.string().max(20000), topic_id: z.string(), post_type: z.enum(['announcement','reminder']), published_at: z.string() })
type PostValues = z.infer<typeof postSchema>
const topicSchema = z.object({ name: z.string().trim().min(1).max(100) })
const toLocalDateTime = (value: string) => { const date = new Date(value); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 16) }
type TopicValues = z.infer<typeof topicSchema>

export function ClassroomPage({ userId, role }: Props) {
  const { classId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const checkinLink = searchParams.get('attendance')
  const attendanceSessionId = searchParams.get('attendanceSession')
  const liveSessionId = searchParams.get('session')
  const targetPostId = searchParams.get('post')
  const focusEnrollmentId = searchParams.get('request')
  const [classItem, setClassItem] = useState<ClassItem | null>(null)
  const [topics, setTopics] = useState<Topic[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [comments, setComments] = useState<Comment[]>([])
  const [profiles, setProfiles] = useState<ProfileRow[]>([])
  const [drafts, setDrafts] = useState<Record<string,string>>({})
  const [editing, setEditing] = useState<Post | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [topicFormOpen, setTopicFormOpen] = useState(false)
  const [topicFilter, setTopicFilter] = useState('')
  const [postSearch, setPostSearch] = useState('')
  const loadSequence = useRef(0)
  const [activeTab, setActiveTab] = useState<'stream' | 'classwork' | 'attendance' | 'grades' | 'people' | 'live'>(() => {
    const requestedTab = searchParams.get('tab')
    return requestedTab === 'classwork' || requestedTab === 'attendance' || requestedTab === 'grades' || requestedTab === 'people' || requestedTab === 'live' ? requestedTab : 'stream'
  })
  const form = useForm<PostValues>({ resolver: zodResolver(postSchema), defaultValues: { title: '', content: '', topic_id: '', post_type: 'announcement', published_at: '' } })
  const topicForm = useForm<TopicValues>({ resolver: zodResolver(topicSchema), defaultValues: { name: '' } })
  const publishTimeValue = form.watch('published_at')
  const postIsScheduled = Boolean(publishTimeValue && new Date(publishTimeValue).getTime() > Date.now())
  const canTeach = role === 'super_admin' || role === 'teacher'
  const clearCheckinLink = useCallback(() => {
    const next = new URLSearchParams(searchParams)
    next.delete('attendance')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => { if (checkinLink) setActiveTab('attendance') }, [checkinLink])
  useEffect(() => {
    const requestedTab = searchParams.get('tab')
    if (requestedTab === 'classwork' || requestedTab === 'attendance' || requestedTab === 'grades' || requestedTab === 'people' || requestedTab === 'stream' || requestedTab === 'live') setActiveTab(requestedTab)
  }, [searchParams])

  useEffect(() => {
    if (!targetPostId || loading || activeTab !== 'stream') return
    setPostSearch('')
    setTopicFilter('')
    const timer = window.setTimeout(() => {
      const post = document.getElementById(`class-post-${targetPostId}`)
      if (post) {
        post.scrollIntoView({ behavior: 'smooth', block: 'center' })
        post.focus({ preventScroll: true })
      }
      const next = new URLSearchParams(searchParams)
      next.delete('post')
      setSearchParams(next, { replace: true })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [activeTab, loading, posts, searchParams, setSearchParams, targetPostId])

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    if (!supabase || !classId) { setLoading(false); return }
    setError('')
    try {
    if (activeTab !== 'stream') {
      const classQuery = supabase.from('classes').select('id,name,section,room').eq('id', classId).single()
      const [classResult, topicResult] = await Promise.all([
        classQuery,
        activeTab === 'classwork'
          ? supabase.from('class_topics').select('id,name,position').eq('class_id', classId).order('position').order('created_at')
          : Promise.resolve(null),
      ])
      if (sequence !== loadSequence.current) return
      const { data, error: classError } = classResult
      if (classError) {
        const accessLost = classError.code === 'PGRST116' || classError.code === '42501'
        setError(accessLost ? 'This class is no longer available to your account.' : classError.message)
        if (accessLost) { setClassItem(null); setTopics([]); setPosts([]); setComments([]); setProfiles([]) }
      }
      else setClassItem(data as ClassItem)
      if (topicResult) {
        if (topicResult.error) setError(topicResult.error.message)
        else setTopics((topicResult.data ?? []) as Topic[])
      }
      setLoading(false)
      return
    }
    const [classResult, topicResult, postResult] = await Promise.all([
      supabase.from('classes').select('id,name,section,room').eq('id', classId).single(),
      supabase.from('class_topics').select('id,name,position').eq('class_id', classId).order('position').order('created_at'),
      supabase.from('class_posts').select('id,class_id,topic_id,author_id,title,content,post_type,is_pinned,published_at,created_at,updated_at').eq('class_id', classId).order('is_pinned', { ascending: false }).order('published_at', { ascending: false }),
    ])
    if (sequence !== loadSequence.current) return
    const failure = classResult.error || topicResult.error || postResult.error
    if (failure) {
      const accessLost = classResult.error?.code === 'PGRST116' || classResult.error?.code === '42501'
      setError(accessLost ? 'This class is no longer available to your account.' : failure.message)
      if (accessLost) { setClassItem(null); setTopics([]); setPosts([]); setComments([]); setProfiles([]) }
      setLoading(false)
      return
    }
    const postRows = (postResult.data ?? []) as Post[]
    setClassItem(classResult.data as ClassItem); setTopics((topicResult.data ?? []) as Topic[]); setPosts(postRows)
    setLoading(false)
    if (postRows.length) {
      const postIds = postRows.map(post => post.id)
      const postAuthorIds = [...new Set(postRows.map(post => post.author_id))]
      const [commentResult, postAuthorResult] = await Promise.all([
        supabase.from('post_comments').select('id,post_id,author_id,content,created_at').in('post_id', postIds).order('created_at'),
        supabase.from('profiles').select('id,first_name,last_name').in('id', postAuthorIds),
      ])
      if (sequence !== loadSequence.current) return
      const commentRows = (commentResult.data ?? []) as Comment[]
      if (commentResult.error) setError(commentResult.error.message)
      else setComments(commentRows)
      const knownPeople = (postAuthorResult.data ?? []) as ProfileRow[]
      const knownIds = new Set(knownPeople.map(person => person.id))
      const missingAuthorIds = [...new Set(commentRows.map(comment => comment.author_id).filter(id => !knownIds.has(id)))]
      const commentAuthorResult = missingAuthorIds.length
        ? await supabase.from('profiles').select('id,first_name,last_name').in('id', missingAuthorIds)
        : { data: [] as ProfileRow[] }
      if (sequence !== loadSequence.current) return
      setProfiles([...knownPeople, ...((commentAuthorResult.data ?? []) as ProfileRow[])])
    } else { setComments([]); setProfiles([]) }
    } catch (cause) {
      if (sequence === loadSequence.current) setError(cause instanceof Error ? cause.message : 'Could not load this class.')
    } finally {
      if (sequence === loadSequence.current) setLoading(false)
    }
  }, [activeTab, classId])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!supabase || !classId) return
    const client = supabase
    const channel = client.channel(`class-details-${classId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'classes', filter: `id=eq.${classId}` }, payload => {
        const updated = payload.new as Partial<ClassItem>
        setClassItem(current => current ? {
          ...current,
          name: updated.name ?? current.name,
          section: updated.section === undefined ? current.section : updated.section,
          room: updated.room === undefined ? current.room : updated.room,
        } : current)
      })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [classId])
  const commentPostIds = useMemo(() => posts.map(post => post.id).join(','), [posts])
  useEffect(() => {
    if (!supabase || role !== 'student' || !classId) return
    const client = supabase
    const channel = client.channel(`class-access-${classId}-${userId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'class_enrollments', filter: `class_id=eq.${classId}` }, payload => {
        const enrollment = payload.new as { student_id?: string; status?: string }
        if (enrollment.student_id === userId && enrollment.status !== 'enrolled') void load()
      })
      .subscribe()
    const accessCheck = activeTab !== 'stream'
      ? window.setInterval(() => {
        if (document.visibilityState === 'visible') void load()
      }, 60_000)
      : undefined
    return () => {
      if (accessCheck !== undefined) window.clearInterval(accessCheck)
      void client.removeChannel(channel)
    }
  }, [activeTab, classId, load, role, userId])
  useEffect(() => {
    if (!supabase || !classId || activeTab !== 'stream') return
    let refreshTimer: number | undefined
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => { void load() }, 180)
    }
    let channel = supabase.channel(`class-stream-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_posts', filter: `class_id=eq.${classId}` }, refresh)
    if (commentPostIds) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'post_comments', filter: `post_id=in.(${commentPostIds})` }, refresh)
    }
    channel.subscribe()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(refreshTimer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      void supabase?.removeChannel(channel)
    }
  }, [activeTab, classId, commentPostIds, load, role])
  useEffect(() => {
    if (!supabase || !classId || activeTab !== 'stream' || role !== 'student') return
    const client = supabase
    let active = true
    let releaseTimer: number | undefined
    const checkNextRelease = async () => {
      const { data, error: releaseError } = await client.rpc('get_next_class_post_release', { target_class: classId })
      if (!active) return
      if (releaseError) {
        setError('Scheduled class posts could not refresh. Confirm Supabase SQL step 90 and your connection; Quorvia will retry automatically.')
        return
      }
      setError(current => current.startsWith('Scheduled class posts could not refresh.') ? '' : current)
      if (releaseTimer !== undefined) window.clearTimeout(releaseTimer)
      releaseTimer = undefined
      if (typeof data !== 'string') return
      const remaining = new Date(data).getTime() - Date.now()
      releaseTimer = window.setTimeout(() => {
        releaseTimer = undefined
        void load()
        void checkNextRelease()
      }, Math.min(Math.max(remaining + 150, 0), 2_147_483_000))
    }
    const discoverSchedule = () => { void load(); void checkNextRelease() }
    void checkNextRelease()
    const fallback = window.setInterval(discoverSchedule, 60_000)
    return () => {
      active = false
      window.clearInterval(fallback)
      if (releaseTimer !== undefined) window.clearTimeout(releaseTimer)
    }
  }, [activeTab, classId, load, role])
  const visiblePosts = useMemo(() => posts.filter(post => (!topicFilter || post.topic_id === topicFilter)
    && `${post.title} ${post.content}`.toLowerCase().includes(postSearch.trim().toLowerCase())), [posts, postSearch, topicFilter])
  const personName = (id: string) => { const p = profiles.find(x => x.id === id); if (id === userId) return 'You'; return p ? [p.first_name,p.last_name].filter(Boolean).join(' ') || 'Class member' : 'Class member' }

  const savePost = form.handleSubmit(async values => {
    if (!supabase || !classId) return
    setBusy(true); setError(''); setNotice('')
    const publishedAt = values.published_at ? new Date(values.published_at).toISOString() : new Date().toISOString()
    const payload = { title: values.title, content: values.content, topic_id: values.topic_id || null, post_type: values.post_type, published_at: publishedAt }
    try {
      let saveError: { code?: string } | null = null
      let staleEdit = false
      if (editing) {
        const { data, error: updateError } = await supabase.from('class_posts').update(payload).eq('id', editing.id).eq('updated_at', editing.updated_at).select('id').maybeSingle()
        saveError = updateError
        staleEdit = !updateError && !data
      } else {
        const { error: insertError } = await supabase.from('class_posts').insert({ ...payload, class_id: classId, author_id: userId })
        saveError = insertError
      }
      if (saveError) setError(saveError.code === '42501'
        ? 'Your teacher access changed. Refresh the class and try again.'
        : 'The post could not be saved. Check your connection and try again.')
      else if (staleEdit) { setError('This post was updated in another tab. Your form is still here; refresh the Stream and review before saving again.'); await load() }
      else { form.reset(); setEditing(null); setNotice(editing ? 'Post updated.' : 'Post published or scheduled.'); await load() }
    } catch {
      setError('The post could not be saved. Your form is still here; check your connection and try again.')
    } finally { setBusy(false) }
  })
  const startEdit = (post: Post) => {
    setEditing(post)
    form.reset({ title: post.title, content: post.content, topic_id: post.topic_id ?? '', post_type: post.post_type, published_at: post.published_at > new Date().toISOString() ? toLocalDateTime(post.published_at) : '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const deletePost = async (post: Post) => {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: deleteError } = await supabase.from('class_posts').delete().eq('id', post.id).eq('updated_at', post.updated_at).select('id').maybeSingle()
      if (deleteError) setError(deleteError.code === '42501'
        ? 'Only the post author or assigned teacher can delete this post.'
        : 'The post could not be deleted. Check your connection and try again.')
      else if (!data) { setNotice('This post changed in another tab. The Stream has been refreshed.'); await load() }
      else { setNotice('Post deleted.'); await load() }
    } catch {
      setError('The post could not be deleted. Check your connection and try again.')
    } finally { setBusy(false) }
  }
  const togglePin = async (post: Post) => {
    if (!supabase) return
    try {
      const { data, error: updateError } = await supabase.from('class_posts').update({ is_pinned: !post.is_pinned }).eq('id', post.id).eq('updated_at', post.updated_at).select('id').maybeSingle()
      if (updateError) setError(updateError.code === '42501'
        ? 'Only the post author or assigned teacher can pin this post.'
        : 'The post could not be updated. Check your connection and try again.')
      else if (!data) { setNotice('This post changed in another tab. The Stream has been refreshed.'); await load() }
      else await load()
    } catch {
      setError('The post could not be updated. Check your connection and try again.')
    }
  }
  const addComment = async (post: Post) => {
    if (!supabase || !drafts[post.id]?.trim()) return
    setBusy(true); setError('')
    try {
      const { error: insertError } = await supabase.from('post_comments').insert({ post_id: post.id, author_id: userId, content: drafts[post.id].trim() })
      if (insertError) setError(insertError.code === '42501'
        ? 'You no longer have access to comment on this post. Refresh the class.'
        : insertError.code === '23514'
          ? 'Comments must contain 1 to 5,000 characters.'
          : 'Your comment could not be posted. It is still here; check your connection and try again.')
      else { setDrafts(prev => ({ ...prev, [post.id]: '' })); await load() }
    } catch {
      setError('Your comment could not be posted. It is still here; check your connection and try again.')
    } finally { setBusy(false) }
  }
  const addTopic = topicForm.handleSubmit(async ({ name }) => {
    if (!supabase || !classId) return
    setBusy(true); setError('')
    try {
      const { error: insertError } = await supabase.from('class_topics').insert({ class_id: classId, name, created_by: userId, position: topics.length })
      if (insertError) setError(insertError.code === '23505'
        ? 'A topic with this name already exists in the class. Choose a different name.'
        : insertError.code === '42501'
          ? 'Only the assigned teacher can manage class topics.'
          : 'The topic could not be added. Your entry is still here; check your connection and try again.')
      else { topicForm.reset(); setTopicFormOpen(false); await load() }
    } catch {
      setError('The topic could not be added. Your entry is still here; check your connection and try again.')
    } finally { setBusy(false) }
  })
  const removeTopic = async (topic: Topic) => {
    if (!supabase) return
    setBusy(true)
    try {
      const { error: deleteError } = await supabase.from('class_topics').delete().eq('id', topic.id)
      if (deleteError) setError(deleteError.code === '42501'
        ? 'Only the assigned teacher can remove class topics.'
        : 'The topic could not be removed. Refresh the class and try again.')
      else await load()
    } catch {
      setError('The topic could not be removed. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  const changeTab = (value: string) => {
    if (!['stream', 'classwork', 'attendance', 'grades', 'people', 'live'].includes(value)) return
    const nextTab = value as typeof activeTab
    setActiveTab(nextTab)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('tab', nextTab)
    if (nextTab !== 'attendance') nextParams.delete('attendance')
    if (nextTab !== 'stream') nextParams.delete('post')
    if (nextTab !== 'people') nextParams.delete('request')
    if (nextTab !== 'classwork') ['focus', 'assignment', 'submission', 'quiz', 'attempt', 'archived'].forEach(key => nextParams.delete(key))
    setSearchParams(nextParams)
  }
  const classTabItems = [
    { value: 'stream', label: 'Stream', icon: <MessageCircle size={16} /> },
    { value: 'classwork', label: 'Classwork', icon: <BookOpen size={16} /> },
    { value: 'attendance', label: 'Attendance', icon: <CalendarCheck2 size={16} /> },
    { value: 'grades', label: 'Grades', icon: <GraduationCap size={16} /> },
    { value: 'people', label: 'People', icon: <Users size={16} /> },
    ...(role !== 'super_admin' ? [{ value: 'live', label: 'Live class', icon: <Video size={16} /> }] : []),
  ]
  const activeSectionLabel = classTabItems.find(item => item.value === activeTab)?.label ?? 'Classroom'

  if (loading) return <div className="page-content"><div className="empty-state"><div className="loading-mark" /><p>Loading classroom…</p></div></div>
  if (!classItem) return <div className="page-content"><div className="classroom-load-error" role="alert"><span>{error || 'This class is unavailable to your account.'}</span>{error && <Button type="button" variant="outline" size="sm" onClick={() => { setLoading(true); void load() }}><RefreshCw size={14} /> Try again</Button>}</div><a className="button button-secondary" href="/classes"><ArrowLeft size={15} /> Back to classes</a></div>
  return <div className="page-content classroom-page"><a className="back-link" href="/classes"><ArrowLeft size={15} /> My classes</a><div className="classroom-heading"><div className="eyebrow eyebrow-dark">{activeSectionLabel.toUpperCase()}</div><h1>{classItem.name}</h1><p>{[classItem.section && `Section ${classItem.section}`, classItem.room && `Room ${classItem.room}`].filter(Boolean).join(' · ') || 'Class learning space'}</p></div>{error && <div className="classroom-load-error" role="alert"><span>{error}</span><Button type="button" variant="outline" size="sm" onClick={() => void load()}><RefreshCw size={14} /> Try again</Button></div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}<Tabs className="classroom-tabs" ariaLabel="Class sections" value={activeTab} onValueChange={changeTab} items={classTabItems}>
    {activeTab === 'stream' && <div className="classroom-layout"><aside className="panel topic-panel"><div className="topic-panel-heading"><div><span className="section-kicker">CLASSWORK</span><h2>Topics</h2></div>{canTeach && <button type="button" className="icon-button" aria-label="Add topic" onClick={() => setTopicFormOpen(v => !v)}><Plus size={16} /></button>}</div><p className="topic-panel-description">Browse class posts by topic.</p>{topicFormOpen && <form className="topic-add-form" onSubmit={addTopic}><Input placeholder="Topic name" {...topicForm.register('name')} /><Button size="sm" disabled={busy}>Add</Button></form>}<button type="button" className={`topic-link ${topicFilter === '' ? 'topic-active' : ''}`} aria-pressed={topicFilter === ''} onClick={() => setTopicFilter('')}><span className="topic-choice-copy"><BookOpen size={14} /> All posts</span><span className="topic-post-count">{posts.length}</span></button>{topics.map(topic => <div className={`topic-item ${topicFilter === topic.id ? 'topic-selected' : ''}`} key={topic.id}><button type="button" className="topic-select" aria-pressed={topicFilter === topic.id} onClick={() => setTopicFilter(topic.id)}><span className="topic-topic-dot" aria-hidden="true" /><span className="topic-select-name">{topic.name}</span><span className="topic-post-count">{posts.filter(post => post.topic_id === topic.id).length}</span></button>{canTeach && <button type="button" className="icon-button" aria-label={`Delete ${topic.name}`} onClick={() => void removeTopic(topic)}><Trash2 size={13} /></button>}</div>)}{topics.length === 0 && <p className="topic-empty-hint">{canTeach ? 'Add topics to keep announcements organized.' : 'Your teacher has not added any topics yet.'}</p>}</aside><section className="stream-column">{canTeach && <form className="panel post-composer" onSubmit={savePost}><div className="admin-heading"><div className="panel-mark"><Plus size={17} /></div><div><span className="section-kicker">TEACHER TOOLS</span><h2>{editing ? 'Edit post' : 'Share with your class'}</h2></div></div><div className="post-form-grid"><label>Post title<Input placeholder="A new announcement" {...form.register('title')} /></label><label>Post type<select {...form.register('post_type')}><option value="announcement">Announcement</option><option value="reminder">Reminder</option></select></label><label>Topic<select {...form.register('topic_id')}><option value="">No topic</option>{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label><label>Publish time <span className="optional-label">LEAVE EMPTY TO PUBLISH NOW</span><Input type="datetime-local" {...form.register('published_at')} /></label></div>{form.formState.errors.title && <div className="field-error">{form.formState.errors.title.message}</div>}<label className="post-content-label">Message<textarea rows={4} placeholder="Write an update for your class…" {...form.register('content')} /></label>{form.formState.errors.content && <div className="field-error">{form.formState.errors.content.message}</div>}<div className="post-form-actions"><Button disabled={busy}><Send size={14} /> {busy ? 'Saving…' : editing ? postIsScheduled ? 'Save schedule' : 'Save changes' : postIsScheduled ? 'Schedule post' : 'Publish post'}</Button>{editing && <Button type="button" variant="outline" onClick={() => { setEditing(null); form.reset() }}>Cancel</Button>}</div></form>}
      {posts.length > 0 && <label className="stream-post-search"><Search size={15} /><input type="search" aria-label="Search class posts" placeholder="Search announcements and reminders" value={postSearch} onChange={event => setPostSearch(event.target.value)} /><span aria-live="polite">{visiblePosts.length} of {posts.length}</span></label>}
      {visiblePosts.length === 0 ? <div className="empty-state"><div className="empty-icon">{posts.length ? <Search size={21} /> : <MessageCircle size={21} />}</div><h2>{posts.length ? "No matching posts" : "No posts yet"}</h2><p>{posts.length ? "Try another search or topic, or clear your filters." : "Class announcements and reminders will appear here."}</p>{posts.length > 0 && (postSearch.trim() || topicFilter) && <Button type="button" size="sm" variant="outline" onClick={() => { setPostSearch(''); setTopicFilter('') }}>Clear filters</Button>}</div> : visiblePosts.map(post => {
        const postComments = comments.filter(comment => comment.post_id === post.id)
        const scheduled = new Date(post.published_at) > new Date()
        const postLink = findFirstWebUrl(post.content)
        return <article id={`class-post-${post.id}`} tabIndex={-1} className={`panel stream-post ${targetPostId === post.id ? "post-notification-target" : ""}`} key={post.id}><div className="stream-post-top"><div className="post-avatar">{personName(post.author_id).slice(0,1).toUpperCase()}</div><div className="post-author"><strong>{personName(post.author_id)}</strong><span>{scheduled ? `Scheduled · ${new Date(post.published_at).toLocaleString()}` : new Date(post.published_at).toLocaleString()}</span></div>{post.is_pinned && <span className="pinned-tag"><Pin size={12} /> PINNED</span>}{canTeach && <div className="post-actions"><button className="icon-button" aria-label={post.is_pinned ? 'Unpin post' : 'Pin post'} onClick={() => void togglePin(post)}><Pin size={15} /></button>{post.author_id === userId && <button className="icon-button" aria-label="Edit post" onClick={() => startEdit(post)}><Edit3 size={15} /></button>}<button className="icon-button" aria-label="Delete post" onClick={() => void deletePost(post)}><Trash2 size={15} /></button></div>}</div><div className="post-title-row"><h2>{post.title}</h2><span className="post-type-label">{post.post_type}</span></div>{topics.find(t => t.id === post.topic_id) && <span className="post-topic-label">{topics.find(t => t.id === post.topic_id)?.name}</span>}<p className="post-body">{post.content}</p>{postLink && <LinkPreviewCard url={postLink} />}<div className="comment-heading"><MessageCircle size={14} /> {postComments.length} {postComments.length === 1 ? 'comment' : 'comments'}</div><div className="comment-list">{postComments.map(comment => <div className="comment-item" key={comment.id}><div className="comment-avatar">{personName(comment.author_id).slice(0,1).toUpperCase()}</div><div><strong>{personName(comment.author_id)}</strong><p>{comment.content}</p></div><span>{new Date(comment.created_at).toLocaleString()}</span></div>)}</div><div className="comment-compose"><Input value={drafts[post.id] ?? ''} disabled={scheduled} onChange={e => setDrafts(prev => ({ ...prev, [post.id]: e.target.value }))} placeholder={scheduled ? "Comments open when this post is published" : "Add a class comment…"} maxLength={5000} /><Button size="sm" disabled={scheduled || busy || !drafts[post.id]?.trim()} onClick={() => void addComment(post)} aria-label="Send comment"><Send size={14} /></Button></div></article>
      })}</section></div>}{activeTab === 'classwork' && <Suspense fallback={<div className="empty-state"><div className="loading-mark" /><p>Loading classwork...</p></div>}><ClassworkPanel classId={classId} userId={userId} topics={topics} canManage={canTeach} /></Suspense>}{activeTab === 'attendance' && <Suspense fallback={<div className="empty-state"><div className="loading-mark" /><p>Loading attendance...</p></div>}><AttendancePanel classId={classId} canManage={canTeach} checkinLink={checkinLink} onCheckinLinkConsumed={clearCheckinLink} focusSessionId={attendanceSessionId} onSessionFocusConsumed={() => { const next = new URLSearchParams(searchParams); next.delete('attendanceSession'); setSearchParams(next, { replace: true }) }} /></Suspense>}{activeTab === 'grades' && <Suspense fallback={<div className="empty-state"><div className="loading-mark" /><p>Loading grades...</p></div>}><GradebookPanel classId={classId} canManage={canTeach} /></Suspense>}{activeTab === 'people' && <Suspense fallback={<div className="empty-state"><div className="loading-mark" /><p>Loading class roster...</p></div>}><PeoplePanel classId={classId} canManage={canTeach} focusEnrollmentId={focusEnrollmentId} /></Suspense>}{activeTab === 'live' && role !== 'super_admin' && <Suspense fallback={<div className="empty-state"><div className="loading-mark" /><p>Opening live class…</p></div>}><ClassLiveCall classId={classId} role={role} className={classItem.name} requestedSessionId={liveSessionId} /></Suspense>}</Tabs></div>
}




