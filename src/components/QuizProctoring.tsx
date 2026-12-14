import { useEffect, useRef, useState } from 'react'
import { Camera, Mic, MicOff, Radio, ShieldAlert } from 'lucide-react'
import { ConnectionState, Room, RoomEvent, Track } from 'livekit-client'
import { supabase } from '../lib/supabase'

type Signal = { id: string; attempt_id: string; sender_id: string; recipient_id: string; kind: 'event' | 'end'; payload: Record<string, unknown> }

export function QuizProctoring({ mode, attemptId, userId, peerId, stream, onFlag }: {
  mode: 'student' | 'teacher'
  attemptId: string
  userId: string
  peerId: string
  stream?: MediaStream
  onFlag?: (flagCount: number, locked: boolean) => void
}) {
  const [status, setStatus] = useState(mode === 'student' ? 'Connecting securely to your teacher…' : 'Waiting for the student camera…')
  const [connected, setConnected] = useState(false)
  const [connectionFailed, setConnectionFailed] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [retryKey, setRetryKey] = useState(0)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [teacherAudioEnabled, setTeacherAudioEnabled] = useState(false)
  const [latestFlag, setLatestFlag] = useState('')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const sendSignalRef = useRef<((kind: Signal['kind'], payload: Signal['payload']) => Promise<void>) | null>(null)
  const seenSignals = useRef(new Set<string>())
  const onFlagRef = useRef(onFlag)
  const suppressEndForRetry = useRef(false)
  const retryLiveConnection = () => { suppressEndForRetry.current = true; setRetrying(true); setRetryKey(value => value + 1) }
  useEffect(() => { onFlagRef.current = onFlag }, [onFlag])

  useEffect(() => {
    if (!supabase) { setStatus('Live monitoring is unavailable: the app is not connected to Supabase.'); return }
    if (mode === 'student' && !stream) { setStatus('Camera and microphone are not available.'); return }
    const client = supabase
    let alive = true
    let room: Room | null = null
    setConnectionFailed(false)
    setRetrying(false)
    let mediaWaitTimer: number | undefined
    const localTrackListeners: Array<{ track: MediaStreamTrack; type: 'mute' | 'unmute' | 'ended'; handler: EventListener }> = []
    const incomingMedia = { audio: false, video: false }
    const remoteTracks = new Map<string, { track: MediaStreamTrack; listeners: Array<{ type: 'mute' | 'unmute' | 'ended'; handler: EventListener }> }>()
    seenSignals.current.clear()
    setRemoteStream(null)
    setConnected(false)
    setLatestFlag('')
    setStatus(mode === 'student' ? 'Connecting securely to your teacher…' : 'Connecting to the secure assessment room…')

    const refreshIncomingMediaStatus = () => {
      setConnected(room?.state === ConnectionState.Connected && incomingMedia.video && incomingMedia.audio)
      if (incomingMedia.video && incomingMedia.audio) setStatus(room?.state === ConnectionState.Connected ? 'Student camera and microphone are live.' : 'Student camera and microphone tracks received; reconnecting…')
      else if (incomingMedia.video) setStatus('Student camera is live; waiting for microphone audio.')
      else if (incomingMedia.audio) setStatus('Student audio is live; waiting for camera video.')
      else setStatus(room?.state === ConnectionState.Connected ? 'Secure connection established; waiting for student camera and microphone.' : 'Waiting for student camera and microphone tracks…')
    }
    const refreshLocalMediaStatus = () => {
      if (mode !== 'student' || !stream) return
      const videoTrack = stream.getVideoTracks()[0]
      const audioTrack = stream.getAudioTracks()[0]
      const videoReady = !!videoTrack && videoTrack.readyState === 'live' && videoTrack.enabled && !videoTrack.muted
      const audioReady = !!audioTrack && audioTrack.readyState === 'live' && audioTrack.enabled && !audioTrack.muted
      const roomConnected = room?.state === ConnectionState.Connected
      setConnected(roomConnected && videoReady && audioReady)
      if (!videoReady && !audioReady) setStatus('Your camera and microphone are paused or unavailable. Check browser permissions and device access; your teacher cannot see or hear you right now.')
      else if (!videoReady) setStatus('Your microphone is live, but your camera is paused or unavailable. Check camera permission and device access.')
      else if (!audioReady) setStatus('Your camera is live, but your microphone is paused or unavailable. Check microphone permission and device access.')
      else setStatus(roomConnected ? 'Your camera and microphone are connected to the secure assessment room.' : 'Your camera and microphone are ready; reconnecting to the secure assessment room…')
    }
    if (mode === 'student' && stream) {
      for (const track of stream.getTracks()) {
        for (const type of ['mute', 'unmute', 'ended'] as const) {
          const handler: EventListener = () => refreshLocalMediaStatus()
          track.addEventListener(type, handler)
          localTrackListeners.push({ track, type, handler })
        }
      }
    }
    const scheduleMediaWaitMessage = () => {
      if (mediaWaitTimer !== undefined) window.clearTimeout(mediaWaitTimer)
      mediaWaitTimer = undefined
      if (mode !== 'teacher' || room?.state !== ConnectionState.Connected || (incomingMedia.video && incomingMedia.audio)) return
      mediaWaitTimer = window.setTimeout(() => {
        if (!alive) return
        if (!incomingMedia.video && !incomingMedia.audio) setStatus('The secure link is connected, but no student camera or microphone media arrived. Check the student’s browser permissions and network, then reopen live view.')
        else if (!incomingMedia.video) setStatus('Student audio arrived, but camera video is missing. Ask the student to check camera permission and device access.')
        else setStatus('Student camera arrived, but microphone audio is missing. Ask the student to check microphone permission and device access.')
      }, 10_000)
    }
    const updateIncomingMedia = (kind: string, available: boolean) => {
      if (!alive || mode !== 'teacher' || (kind !== 'audio' && kind !== 'video')) return
      incomingMedia[kind] = available
      refreshIncomingMediaStatus()
      scheduleMediaWaitMessage()
    }
    const rebuildRemoteStream = () => {
      const tracks = [...remoteTracks.values()].map(item => item.track).filter(track => track.readyState === 'live')
      setRemoteStream(tracks.length ? new MediaStream(tracks) : null)
    }
    const send = async (kind: Signal['kind'], payload: Signal['payload']) => {
      if (!alive) return
      const payloadBytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength
      if (payloadBytes > 2048) {
        if (alive) setStatus('Live monitoring event was too large to send.')
        return
      }
      try {
        const { error } = await client.from('quiz_proctor_signals').insert({ attempt_id: attemptId, sender_id: userId, recipient_id: peerId, kind, payload })
        if (error && alive) setStatus(`Live monitoring event could not be sent. Check SQL steps 41, 82, and 85. ${error.message}`)
      } catch (failure) {
        if (alive) setStatus(`Live monitoring event could not be sent. Check your connection. ${failure instanceof Error ? failure.message : ''}`)
      }
    }
    sendSignalRef.current = send
    const handleSignal = async (signal: Signal) => {
      if (!alive || signal.attempt_id !== attemptId || signal.sender_id !== peerId || seenSignals.current.has(signal.id)) return
      seenSignals.current.add(signal.id)
      if (signal.kind === 'event' && mode === 'teacher') {
        const payload = signal.payload as Record<string, unknown>
        setLatestFlag(typeof payload.message === 'string' ? payload.message : 'Automated proctoring event')
      } else if (signal.kind === 'end' && mode === 'student') {
        setStatus('The teacher closed the live view. Your camera stays active for local exam checks.')
      }
      try { await client.from('quiz_proctor_signals').delete().eq('id', signal.id) }
      catch { if (alive) setStatus('A live monitoring event could not be cleared. It will retry while this view is open.') }
    }
    const channel = client.channel(`quiz-proctor-${attemptId}-${mode}-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'quiz_proctor_signals', filter: `recipient_id=eq.${userId}` }, event => { void handleSignal(event.new as Signal) })
      .subscribe(state => { if (state === 'CHANNEL_ERROR' && alive) setStatus('Assessment event updates are unavailable. Apply Supabase SQL steps 41 and 82, then retry.') })

    const loadPendingSignals = async () => {
      let data: Signal[] | null = null
      let error: { message: string } | null = null
      try {
        const result = await client.from('quiz_proctor_signals').select('id,attempt_id,sender_id,recipient_id,kind,payload,created_at').eq('attempt_id', attemptId).eq('recipient_id', userId).order('created_at')
        data = result.data as Signal[] | null
        error = result.error
      } catch (failure) {
        if (alive) setStatus(`Assessment event updates are unavailable. Check your connection. ${failure instanceof Error ? failure.message : ''}`)
        return
      }
      if (error) { if (alive) setStatus(`Assessment event updates are unavailable. Check SQL step 82: ${error.message}`); return }
      for (const signal of (data ?? []) as Signal[]) await handleSignal(signal)
    }
    const connectLiveKit = async () => {
      await new Promise<void>(resolve => {
        if (channel.state === 'joined') { resolve(); return }
        const poll = window.setInterval(() => { if (channel.state === 'joined') { window.clearInterval(poll); window.clearTimeout(timeout); resolve() } }, 100)
        const timeout = window.setTimeout(() => { window.clearInterval(poll); resolve() }, 5000)
      })
      if (!alive) return
      await loadPendingSignals()
      const { data, error } = await client.functions.invoke('class-live-call', { body: { mode: 'quiz_join', attemptId } })
      if (error || !data) {
        const context = (error as { context?: unknown } | null)?.context
        const response = typeof Response !== 'undefined' && context instanceof Response ? await context.clone().json().catch(() => null) as { error?: unknown } | null : null
        const message = typeof response?.error === 'string' ? response.error : error?.message ?? 'The assessment room could not be opened.'
        if (alive) { setStatus(`Live camera and microphone could not connect. ${message}`); setConnectionFailed(true) }
        return
      }
      const connection = data as { token?: string; serverUrl?: string }
      if (!connection.token || !connection.serverUrl) { if (alive) { setStatus('The assessment room returned an incomplete connection. Redeploy class-live-call and retry.'); setConnectionFailed(true) }; return }
      const liveRoom = new Room({ adaptiveStream: true, dynacast: true })
      room = liveRoom
      const handleTrackSubscribed = (track: import('livekit-client').RemoteTrack, publication: import('livekit-client').RemoteTrackPublication) => {
        if (!alive || mode !== 'teacher') return
        const mediaTrack = track.mediaStreamTrack
        const id = publication.trackSid || mediaTrack.id
        const listeners: Array<{ type: 'mute' | 'unmute' | 'ended'; handler: EventListener }> = []
        const attach = (type: 'mute' | 'unmute' | 'ended', available: boolean) => {
          const handler: EventListener = () => updateIncomingMedia(mediaTrack.kind, available)
          mediaTrack.addEventListener(type, handler)
          listeners.push({ type, handler })
        }
        attach('mute', false); attach('unmute', true); attach('ended', false)
        remoteTracks.set(id, { track: mediaTrack, listeners })
        updateIncomingMedia(mediaTrack.kind, mediaTrack.readyState === 'live' && !mediaTrack.muted)
        rebuildRemoteStream()
      }
      const handleTrackUnsubscribed = (_track: import('livekit-client').RemoteTrack, publication: import('livekit-client').RemoteTrackPublication) => {
        const id = publication.trackSid
        const item = remoteTracks.get(id)
        if (item) for (const listener of item.listeners) item.track.removeEventListener(listener.type, listener.handler)
        remoteTracks.delete(id)
        const remainingKinds = new Set([...remoteTracks.values()].map(item => item.track.kind))
        if (!remainingKinds.has('video')) incomingMedia.video = false
        if (!remainingKinds.has('audio')) incomingMedia.audio = false
        refreshIncomingMediaStatus()
        scheduleMediaWaitMessage()
        rebuildRemoteStream()
      }
      liveRoom.on(RoomEvent.TrackSubscribed, handleTrackSubscribed)
      liveRoom.on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed)
      liveRoom.on(RoomEvent.ConnectionStateChanged, state => {
        if (!alive) return
        if (mode === 'teacher') { refreshIncomingMediaStatus(); scheduleMediaWaitMessage() }
        else {
          if (state === ConnectionState.Connected) refreshLocalMediaStatus()
          else setConnected(false)
        }
        if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) setStatus('Live monitoring connection interrupted. Reconnecting…')
        if (state === ConnectionState.Disconnected) { setConnected(false); setConnectionFailed(true); setStatus('Live monitoring disconnected. Reconnect to restore the live view.') }
      })
      liveRoom.on(RoomEvent.ParticipantConnected, participant => {
        if (mode === 'student' && alive) setStatus(`${participant.name || 'Your teacher'} opened the live camera and microphone view.`)
      })
      try {
        await liveRoom.connect(connection.serverUrl, connection.token)
        if (!alive) return
        if (mode === 'student') refreshLocalMediaStatus()
        else { refreshIncomingMediaStatus(); scheduleMediaWaitMessage() }
        if (mode === 'student' && stream) {
          const videoTrack = stream.getVideoTracks()[0]
          const audioTrack = stream.getAudioTracks()[0]
          if (!videoTrack || !audioTrack) throw new Error('Both camera and microphone tracks are required.')
          await liveRoom.localParticipant.publishTrack(videoTrack, { source: Track.Source.Camera })
          await liveRoom.localParticipant.publishTrack(audioTrack, { source: Track.Source.Microphone })
          if (alive) refreshLocalMediaStatus()
        }
      } catch (cause) {
        if (alive) setStatus(`Could not connect the live camera and microphone. Check your network and retry. ${cause instanceof Error ? cause.message : ''}`)
      }
    }
    void connectLiveKit()
    const pollSignals = window.setInterval(() => { if (document.visibilityState === 'visible') void loadPendingSignals() }, 2500)
    return () => {
      if (mode === 'teacher' && !suppressEndForRetry.current) void send('end', {})
      suppressEndForRetry.current = false
      alive = false
      window.clearInterval(pollSignals)
      if (mediaWaitTimer !== undefined) window.clearTimeout(mediaWaitTimer)
      for (const listener of localTrackListeners) listener.track.removeEventListener(listener.type, listener.handler)
      void client.removeChannel(channel)
      if (sendSignalRef.current === send) sendSignalRef.current = null
      for (const item of remoteTracks.values()) for (const listener of item.listeners) item.track.removeEventListener(listener.type, listener.handler)
      if (room) void room.disconnect()
      remoteTracks.clear()
    }
  }, [attemptId, mode, peerId, retryKey, stream, userId])

  const toggleTeacherAudio = () => {
    const video = videoRef.current
    const enable = !teacherAudioEnabled
    setTeacherAudioEnabled(enable)
    if (video) {
      video.muted = !enable
      if (enable) void video.play().catch(() => setStatus('Tap the video play control to start the live feed.'))
    }
  }

  useEffect(() => {
    if (mode !== 'student' || !stream || !videoRef.current) return
    let alive = true
    let timer = 0
    let detector: import('@mediapipe/tasks-vision').FaceLandmarker | null = null
    const activeFlagCodes = new Set<string>()
    let missingSince = 0
    let gazeAwaySince = 0
    let turnedAwaySince = 0
    const emit = (code: string, message: string) => {
      // Count a condition once per episode. Continuous head/gaze movement should
      // not create repeated flags and lock a student out while they remain turned.
      if (activeFlagCodes.has(code)) return
      activeFlagCodes.add(code)
      setLatestFlag(message)
      const now = Date.now()
      void sendSignalRef.current?.('event', { code, message, at: new Date(now).toISOString() })
      if (supabase && mode === 'student' && code !== 'face_check_unavailable') {
        void Promise.resolve(supabase.rpc('record_quiz_proctor_flag', { target_attempt: attemptId, target_code: code, target_message: message }))
          .then(({ data, error }) => {
            if (error) { if (alive) setStatus(`Flag could not be recorded. Confirm SQL step 79 is applied. ${error.message}`); return }
            const result = data as { flag_count?: number; locked?: boolean }
            if (typeof result.flag_count === 'number') onFlagRef.current?.(result.flag_count, result.locked === true)
          }).catch((failure: unknown) => {
            if (alive) setStatus(`Flag could not be recorded. Check your connection and SQL step 79. ${failure instanceof Error ? failure.message : ''}`)
          })
      }
    }
    const flagTabChange = () => {
      if (document.visibilityState === 'hidden') emit('tab_hidden', 'Assessment was minimized or moved out of view. Return to the exam and focus on the questions.')
      else if (document.hasFocus()) activeFlagCodes.delete('tab_hidden')
    }
    const flagWindowBlur = () => emit('tab_hidden', 'The assessment window lost focus. Return to the exam and focus on the questions.')
    const clearWindowBlur = () => { if (document.visibilityState === 'visible') activeFlagCodes.delete('tab_hidden') }
    document.addEventListener('visibilitychange', flagTabChange)
    window.addEventListener('blur', flagWindowBlur)
    window.addEventListener('focus', clearWindowBlur)
    const initialize = async () => {
      try {
        const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
        const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm')
        detector = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', delegate: 'CPU' },
          runningMode: 'VIDEO', numFaces: 3, outputFaceBlendshapes: true,
        })
        if (!alive) { detector.close(); return }
        const video = videoRef.current
        if (!video) return
        timer = window.setInterval(() => {
          if (!alive || !detector || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) return
          const faceResult = detector.detectForVideo(video, performance.now())
          const faces = faceResult.faceLandmarks
          if (!faces.length) {
            if (!missingSince) missingSince = Date.now()
            if (Date.now() - missingSince > 2500) emit('face_missing', 'No face detected in the camera view. Review this flag with the student.')
            return
          }
          missingSince = 0
          activeFlagCodes.delete('face_missing')
          if (faces.length > 1) { emit('multiple_faces', 'More than one face detected in the camera view. Review this flag with the student.'); return }
          activeFlagCodes.delete('multiple_faces')
          const eyeLookAway = (faceResult.faceBlendshapes?.[0]?.categories ?? []).some(category => category.categoryName.startsWith('eyeLook') && category.score > 0.75)
          if (eyeLookAway) {
            if (!gazeAwaySince) gazeAwaySince = Date.now()
            if (Date.now() - gazeAwaySince > 1400) emit('gaze_estimate', 'Eye-direction estimate suggests the student may be looking away. It can be inaccurate; review manually.')
          } else { gazeAwaySince = 0; activeFlagCodes.delete('gaze_estimate') }
          const points = faces[0]
          const leftEye = points[33]
          const rightEye = points[263]
          const nose = points[1]
          const eyeWidth = Math.abs(rightEye.x - leftEye.x)
          const offset = eyeWidth > 0 ? (nose.x - (leftEye.x + rightEye.x) / 2) / eyeWidth : 0
          if (Math.abs(offset) > 0.2) {
            if (!turnedAwaySince) turnedAwaySince = Date.now()
            if (Date.now() - turnedAwaySince > 900) emit('face_direction', 'Face direction appears turned away from the screen. This automated estimate can be inaccurate; review manually.')
          } else { turnedAwaySince = 0; activeFlagCodes.delete('face_direction') }
          if (!activeFlagCodes.size) setLatestFlag('Face visible; no current focus flag.')
        }, 650)
      } catch {
        if (alive) emit('face_check_unavailable', 'Face analysis could not load on this device or network. The teacher can still view the live camera.')
      }
    }
    void initialize()
    return () => { alive = false; document.removeEventListener('visibilitychange', flagTabChange); window.removeEventListener('blur', flagWindowBlur); window.removeEventListener('focus', clearWindowBlur); window.clearInterval(timer); detector?.close() }
  }, [attemptId, mode, stream])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.srcObject = mode === 'student' ? stream ?? null : remoteStream
    // Let the teacher's camera view autoplay reliably. Browsers block autoplay
    // when sound is unmuted, so audio is enabled by an explicit teacher click.
    if (mode === 'teacher') {
      video.muted = !teacherAudioEnabled
      if (remoteStream) void video.play().catch(() => setStatus('Live feed connected. Press play to view the student camera.'))
    }
  }, [mode, remoteStream, stream, teacherAudioEnabled])

  return <div className={`quiz-proctor-panel ${mode === 'teacher' ? 'is-teacher' : 'is-student'}`}>
    <div className="quiz-proctor-preview"><video ref={videoRef} autoPlay playsInline controls={mode === 'teacher'} muted={mode === 'student' || !teacherAudioEnabled} /><div className="quiz-proctor-status"><span className={connected ? 'is-live' : ''}><Radio size={13} /> {status}</span></div></div>
    <div className="quiz-proctor-label"><span>{mode === 'student' ? 'Your camera preview' : 'Student live view'}</span><span><Camera size={13} /> Camera <Mic size={13} /> Microphone</span></div>
    {connectionFailed && <button type="button" className="quiz-proctor-retry-button" onClick={retryLiveConnection} disabled={retrying}>{retrying ? 'Reconnecting...' : 'Reconnect live view'}</button>}
    {mode === 'teacher' && remoteStream && <button type="button" className="quiz-proctor-audio-button" onClick={toggleTeacherAudio}>{teacherAudioEnabled ? <Mic size={14} /> : <MicOff size={14} />}{teacherAudioEnabled ? 'Mute student audio' : 'Enable student audio'}</button>}
    {mode === 'teacher' && !remoteStream && <p className="quiz-proctor-help"><ShieldAlert size={14} /> Live video depends on the student allowing camera and microphone access and the network allowing WebRTC. This session is not recorded.</p>}
    {mode === 'teacher' && latestFlag && <p className="quiz-proctor-flag" role="status"><ShieldAlert size={14} /> {latestFlag}</p>}
    {mode === 'student' && latestFlag && <p className="quiz-proctor-help" role="status"><ShieldAlert size={14} /> {latestFlag}</p>}
  </div>
}
