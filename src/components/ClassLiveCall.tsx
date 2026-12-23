import { useCallback, useEffect, useRef, useState } from 'react'
import { LiveKitRoom, VideoConference, useParticipants, useRoomContext } from '@livekit/components-react'
import { RoomEvent } from 'livekit-client'
import { Hand, LoaderCircle, LogOut, Maximize2, Minimize2, Users, Video, VideoOff } from 'lucide-react'
import { supabase } from '../lib/supabase'
import '@livekit/components-styles'
import '../styles-live-class.css'

type Session = { id: string; class_id: string; teacher_id: string; started_at: string; ended_at: string | null }
type Props = { classId: string; role: 'super_admin' | 'teacher' | 'student'; className: string; requestedSessionId?: string | null }
type LiveToken = { token: string; serverUrl: string; sessionId: string }

async function describeFunctionFailure(error: unknown): Promise<string> {
  const fallback = error instanceof Error ? error.message : 'The live-class service request failed.'
  const context = (error as { context?: unknown } | null)?.context
  if (typeof Response !== 'undefined' && context instanceof Response) {
    const status = context.status
    const payload = await context.clone().json().catch(() => null) as { error?: unknown; message?: unknown } | null
    const serverMessage = typeof payload?.error === 'string' ? payload.error : typeof payload?.message === 'string' ? payload.message : ''
    if (status === 404) return `The class-live-call Edge Function is not deployed or its route is missing. ${serverMessage} Deploy the function to this Supabase project, then retry.`
    if (serverMessage) return serverMessage
    if (status === 401) return 'Supabase could not verify your login. Sign out, sign in again, and retry.'
    if (status === 403) return 'The live-class request was denied. Check that APP_ORIGIN exactly matches this site and that you are the assigned teacher for this active class.'
    if (status === 503) return 'Live-class server setup is incomplete. Configure LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and APP_ORIGIN in Supabase secrets.'
    return `The live-class Edge Function returned HTTP ${status}. Check its Supabase function logs and the SQL step 78 setup.`
  }
  if (/non-2xx/i.test(fallback)) return 'The live-class Edge Function rejected the request. Confirm it is deployed, SQL step 78 is applied, and its LiveKit secrets and APP_ORIGIN are configured.'
  if (/failed to send|fetch|network|cors/i.test(fallback)) return 'Quorvia could not reach the live-class Edge Function. Check its deployment and make sure APP_ORIGIN exactly matches the website URL.'
  return fallback
}

function ClassroomActions({ canEnd, onEnd, ending, expanded, onToggleExpanded }: { canEnd: boolean; onEnd: () => void; ending: boolean; expanded: boolean; onToggleExpanded: () => void }) {
  const room = useRoomContext()
  const [handRaised, setHandRaised] = useState(false)
  const [raisedHands, setRaisedHands] = useState<Array<{ identity: string; name: string }>>([])
  const [reactionFeed, setReactionFeed] = useState<Array<{ id: number; identity: string; name: string; emoji: string }>>([])
  const [interactionError, setInteractionError] = useState('')
  const reactionId = useRef(0)
  const reactionTimers = useRef(new Set<number>())
  const updateRaisedHand = useCallback((identity: string, name: string, raised: boolean) => {
    setRaisedHands(current => raised
      ? [...current.filter(person => person.identity !== identity), { identity, name }]
      : current.filter(person => person.identity !== identity))
  }, [])
  const addReaction = useCallback((identity: string, name: string, emoji: string) => {
    const id = ++reactionId.current
    setReactionFeed(current => [...current.slice(-3), { id, identity, name, emoji }])
    const timer = window.setTimeout(() => {
      reactionTimers.current.delete(timer)
      setReactionFeed(current => current.filter(item => item.id !== id))
    }, 3200)
    reactionTimers.current.add(timer)
  }, [])
  useEffect(() => {
    const receive = (payload: Uint8Array, participant?: { identity?: string; name?: string }) => {
      try {
        const message = JSON.parse(new TextDecoder().decode(payload)) as { kind?: string; raised?: boolean; emoji?: string }
        const identity = participant?.identity ?? 'participant'
        const name = participant?.name?.trim() || identity
        if (identity === room.localParticipant.identity) return
        if (message.kind === 'hand') updateRaisedHand(identity, name, Boolean(message.raised))
        if (message.kind === 'reaction' && message.emoji) addReaction(identity, name, message.emoji)
      } catch { /* ignore unrelated data messages */ }
    }
    const participantLeft = (participant: import('livekit-client').RemoteParticipant) => {
      setRaisedHands(current => current.filter(person => person.identity !== participant.identity))
    }
    room.on(RoomEvent.DataReceived, receive)
    room.on(RoomEvent.ParticipantDisconnected, participantLeft)
    return () => {
      room.off(RoomEvent.DataReceived, receive)
      room.off(RoomEvent.ParticipantDisconnected, participantLeft)
      reactionTimers.current.forEach(timer => window.clearTimeout(timer))
      reactionTimers.current.clear()
    }
  }, [addReaction, room, updateRaisedHand])
  const send = async (payload: object) => {
    try {
      await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(payload)), { reliable: true, topic: 'quorvia-classroom' })
      setInteractionError('')
      const message = payload as { kind?: string; emoji?: string }
      if (message.kind === 'reaction' && message.emoji) {
        addReaction(room.localParticipant.identity, room.localParticipant.name?.trim() || 'You', message.emoji)
      }
    } catch {
      setInteractionError('This interaction could not be sent. Check your connection and try again.')
    }
  }
  const toggleHand = () => {
    const next = !handRaised
    const participant = room.localParticipant
    setHandRaised(next)
    updateRaisedHand(participant.identity, participant.name?.trim() || 'You', next)
    void send({ kind: 'hand', raised: next })
  }
  return <div className="live-class-actions" aria-label="Live class interactions">
    <div className="live-class-quick-actions"><button type="button" aria-pressed={handRaised} aria-label={handRaised ? 'Lower hand' : 'Raise hand'} onClick={toggleHand}><Hand size={16} /> {handRaised ? 'Lower hand' : 'Raise hand'}</button>{['👏', '👍', '❤️', '🎉'].map(emoji => <button className="live-class-emoji" key={emoji} type="button" aria-label={`React ${emoji}`} onClick={() => void send({ kind: 'reaction', emoji })}>{emoji}</button>)}{raisedHands.length > 0 && <span className="live-class-raised-count" aria-live="polite"><Hand size={14} /> {raisedHands.map(person => person.name).join(', ')} raised hand</span>}</div>
    {reactionFeed.length > 0 && <div className="live-class-reaction-feed" aria-live="polite">{reactionFeed.map(item => <div className="live-class-reaction-pop" key={item.id}><span><strong>{item.name}</strong> reacted</span><b>{item.emoji}</b></div>)}</div>}
    <div className="live-class-utility-actions"><button className="live-class-fullscreen-button" type="button" aria-label={expanded ? 'Exit full screen' : 'Enter full screen'} title={expanded ? 'Exit full screen' : 'Full screen'} aria-pressed={expanded} onClick={onToggleExpanded}>{expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}<span className="live-class-fullscreen-long">{expanded ? 'Exit full screen' : 'Full screen'}</span><span className="live-class-fullscreen-short">{expanded ? 'Exit' : 'Full'}</span></button><button className="live-class-leave-button" type="button" aria-label="Leave live class" onClick={() => void room.disconnect()}><LogOut size={15} /><span>Leave</span></button>{canEnd && <button className="live-class-end-button" type="button" disabled={ending} onClick={onEnd}>{ending ? <LoaderCircle className="spin" size={15} /> : <VideoOff size={15} />}<span className="live-class-end-long">{ending ? 'Ending class…' : 'End for everyone'}</span><span className="live-class-end-short">{ending ? 'Ending…' : 'End class'}</span></button>}</div>
    {interactionError && <span className="live-class-interaction-error" role="status">{interactionError}</span>}
  </div>
}

function LiveCallHeader({ className, classId }: { className: string; classId: string }) {
  const participants = useParticipants()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return <header className="meet-call-header"><div className="meet-call-heading"><span className="meet-call-live-indicator"><i /> LIVE</span><span className="meet-call-header-divider" /><time>{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time><span className="meet-call-header-divider" /><strong>{className}</strong><span className="meet-call-room-code">ROOM {classId.slice(0, 6).toUpperCase()}</span></div><span className="meet-call-participants"><Users size={16} /><b>{participants.length}</b><span>in call</span></span></header>
}

export function ClassLiveCall({ classId, role, className, requestedSessionId }: Props) {
  const isTeacher = role === 'teacher'
  const [session, setSession] = useState<Session | null>(null)
  const [connection, setConnection] = useState<LiveToken | null>(null)
  const [busy, setBusy] = useState(false)
  const [ending, setEnding] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loadComplete, setLoadComplete] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const roomShellRef = useRef<HTMLDivElement>(null)
  const enteringRef = useRef(false)
  const endingRef = useRef(false)
  const nativeFullscreenRef = useRef(false)
  const refreshSequence = useRef(0)

  const toggleExpanded = async () => {
    if (expanded) {
      if (nativeFullscreenRef.current && document.fullscreenElement) {
        try { await document.exitFullscreen() } catch { setExpanded(false) }
      } else setExpanded(false)
      return
    }
    setExpanded(true)
    const shell = roomShellRef.current
    if (shell?.requestFullscreen) {
      try {
        await shell.requestFullscreen()
        nativeFullscreenRef.current = document.fullscreenElement === shell
      } catch { nativeFullscreenRef.current = false }
    }
  }

  const exitCallFullscreen = async () => {
    setExpanded(false)
    const shouldExitNativeFullscreen = nativeFullscreenRef.current && document.fullscreenElement === roomShellRef.current
    nativeFullscreenRef.current = false
    if (shouldExitNativeFullscreen) {
      try { await document.exitFullscreen() } catch { /* CSS fallback below still restores the page. */ }
    }
  }

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (document.fullscreenElement === roomShellRef.current) {
        nativeFullscreenRef.current = true
        setExpanded(true)
      } else if (nativeFullscreenRef.current) {
        nativeFullscreenRef.current = false
        setExpanded(false)
      }
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      if (document.fullscreenElement === roomShellRef.current) void document.exitFullscreen().catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    if (!expanded) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [expanded])

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current
    const isLatest = () => sequence === refreshSequence.current
    if (!supabase || !classId) { setLoadComplete(true); setError('Quorvia is not connected to the school workspace.'); return }
    try {
      let sessionQuery = supabase.from('class_live_sessions').select('id,class_id,teacher_id,started_at,ended_at').eq('class_id', classId)
      sessionQuery = requestedSessionId ? sessionQuery.eq('id', requestedSessionId) : sessionQuery.order('started_at', { ascending: false }).limit(1)
      const { data, error: queryError } = await sessionQuery.maybeSingle()
      if (!isLatest()) return
      if (queryError) setError('Live class status is unavailable. Apply SQL step 78, then refresh this page.')
      else { setSession(data && !data.ended_at ? data as Session : null); setError('') }
    } catch (cause) {
      if (isLatest()) setError(cause instanceof Error ? `Could not refresh live-class status: ${cause.message}` : 'Could not refresh live-class status.')
    } finally {
      if (isLatest()) setLoadComplete(true)
    }
  }, [classId, requestedSessionId])

  useEffect(() => {
    void refresh()
    let fallbackTimer: number | undefined
    const startFallbackPolling = () => {
      if (fallbackTimer !== undefined) return
      fallbackTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') void refresh()
      }, 12_000)
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    window.addEventListener('pageshow', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    if (!supabase) {
      startFallbackPolling()
      return () => {
        window.clearInterval(fallbackTimer)
        window.removeEventListener('pageshow', refreshWhenVisible)
        document.removeEventListener('visibilitychange', refreshWhenVisible)
      }
    }
    // Start a small fallback immediately, then stop it once the channel is confirmed.
    startFallbackPolling()
    const channel = supabase.channel(`live-class-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_live_sessions', filter: `class_id=eq.${classId}` }, () => { void refresh() })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          window.clearInterval(fallbackTimer)
          fallbackTimer = undefined
        }
        else startFallbackPolling()
      })
    return () => {
      window.clearInterval(fallbackTimer)
      window.removeEventListener('pageshow', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      void supabase?.removeChannel(channel)
      refreshSequence.current += 1
    }
  }, [classId, refresh])

  const enter = async (mode: 'start' | 'join', currentSession?: Session) => {
    if (!supabase || enteringRef.current) return
    enteringRef.current = true
    setBusy(true); setError(''); setNotice('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('class-live-call', { body: { mode, classId, ...(currentSession ? { sessionId: currentSession.id } : {}) } })
      if (invokeError) {
        const bodyMessage = typeof data?.error === 'string' ? data.error : ''
        setError(bodyMessage || await describeFunctionFailure(invokeError))
        return
      }
      if (data?.error) { setError(data.error); return }
      if (!data?.token || !data?.serverUrl || !data?.sessionId) { setError('The live call server returned an incomplete room connection.'); return }
      setConnection(data as LiveToken)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not connect to the live class. Check your connection and try again.')
    } finally {
      enteringRef.current = false
      setBusy(false)
    }
  }

  const endForEveryone = async () => {
    if (!supabase || !session || endingRef.current) return
    endingRef.current = true
    setEnding(true); setError('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('class-live-call', { body: { mode: 'end', classId, sessionId: session.id } })
      if (invokeError || data?.error) { setError(data?.error || await describeFunctionFailure(invokeError)); return }
      await exitCallFullscreen()
      setConnection(null); setSession(null); setNotice('The live class ended. Everyone was disconnected.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not end the live class. Please try again.')
    } finally {
      endingRef.current = false
      setEnding(false)
    }
  }

  useEffect(() => {
    if (session?.ended_at || (session && connection && session.id !== connection.sessionId)) {
      if (connection) {
        setConnection(null)
        if (!isTeacher) setNotice('The teacher ended the live class.')
      }
    }
  }, [connection, isTeacher, session])

  return <section className={`class-live-panel${connection ? ' has-live-call' : ''}`}>
    {!connection && <header className="class-live-heading"><span className="class-live-icon"><Video size={19} /></span><div><span className="section-kicker">LIVE CLASSROOM</span><h2>{className}</h2><p>{session ? `Live since ${new Date(session.started_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Meet with your enrolled students in a private video room.'}</p></div>{session && <span className="class-live-badge"><i /> LIVE</span>}</header>}
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success admin-notice" role="status">{notice}</div>}
    {!loadComplete ? <div className="live-class-empty"><LoaderCircle className="spin" size={20} /> Checking room status…</div> : connection ? <div ref={roomShellRef} className={`live-class-room-shell${expanded ? ' is-expanded' : ''}`}><LiveKitRoom token={connection.token} serverUrl={connection.serverUrl} connect audio video options={{ disconnectOnPageLeave: false }} onDisconnected={() => { void exitCallFullscreen(); setConnection(null) }} data-lk-theme="default" className="live-class-room"><LiveCallHeader className={className} classId={classId} /><VideoConference /><ClassroomActions canEnd={isTeacher} onEnd={() => void endForEveryone()} ending={ending} expanded={expanded} onToggleExpanded={() => void toggleExpanded()} /></LiveKitRoom></div> : session ? <div className="live-class-empty"><span className="live-class-ready-mark"><Video size={20} /></span><div><strong>Your class is live</strong><p>{isTeacher ? 'Rejoin the room or end the call for everyone.' : 'Your teacher is waiting. Join the room when you are ready.'}</p></div><button type="button" className="button button-primary" disabled={busy} onClick={() => void enter('join', session)}>{busy ? <><LoaderCircle className="spin" size={15} /> Connecting…</> : <><Video size={15} /> {isTeacher ? 'Join live room' : 'Join class'}</>}</button>{isTeacher && <button className="live-class-end-button" type="button" disabled={ending} onClick={() => void endForEveryone()}><VideoOff size={15} /> End for everyone</button>}</div> : isTeacher ? <div className="live-class-empty"><span className="live-class-ready-mark"><Video size={20} /></span><div><strong>Start an online class</strong><p>Enrolled students receive a notification and can join this class room.</p></div><button type="button" className="button button-primary" disabled={busy} onClick={() => void enter('start')}>{busy ? <><LoaderCircle className="spin" size={15} /> Starting…</> : <><Video size={15} /> Start live class</>}</button></div> : <div className="live-class-empty"><span className="live-class-ready-mark"><Video size={20} /></span><div><strong>{requestedSessionId ? 'This live class has ended' : 'No live class right now'}</strong><p>{requestedSessionId ? 'The session in this notification is no longer active. Ask your teacher if the call should still be open.' : "You'll get a notification here when your teacher starts a call."}</p></div></div>}
    {!connection && <p className="live-class-privacy-note">Camera and microphone start only after you choose to join and grant browser permission. In-call chat, reactions, hand raises, and screen sharing are available in the room.</p>}
  </section>
}
