import { useEffect, useRef, useState } from 'react'
import { Camera, Mic, MicOff, Radio, ShieldAlert } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Signal = { id: string; attempt_id: string; sender_id: string; recipient_id: string; kind: 'offer' | 'answer' | 'ice' | 'event' | 'end'; payload: RTCSessionDescriptionInit | RTCIceCandidateInit | Record<string, unknown> }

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
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [teacherAudioEnabled, setTeacherAudioEnabled] = useState(false)
  const [latestFlag, setLatestFlag] = useState('')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const sendSignalRef = useRef<((kind: Signal['kind'], payload: Signal['payload']) => Promise<void>) | null>(null)
  const seenSignals = useRef(new Set<string>())
  const queuedCandidates = useRef<RTCIceCandidateInit[]>([])
  const onFlagRef = useRef(onFlag)
  useEffect(() => { onFlagRef.current = onFlag }, [onFlag])

  useEffect(() => {
    if (!supabase) { setStatus('Live monitoring is unavailable: the app is not connected to Supabase.'); return }
    if (mode === 'student' && !stream) { setStatus('Camera and microphone are not available.'); return }
    const client = supabase
    let alive = true
    let remoteDescriptionReady = false
    const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
    pcRef.current = peer
    if (mode === 'student' && stream) for (const track of stream.getTracks()) peer.addTrack(track, stream)
    peer.ontrack = event => { if (alive) setRemoteStream(event.streams[0] ?? null) }
    peer.onconnectionstatechange = () => {
      if (!alive) return
      const state = peer.connectionState
      setConnected(state === 'connected')
      if (state === 'connected') setStatus('Live camera and microphone connected')
      else if (state === 'failed') setStatus('Could not connect across this network. Ask the teacher to retry or use another network.')
      else if (state === 'disconnected') setStatus('Connection interrupted. Trying to reconnect…')
    }

    const send = async (kind: Signal['kind'], payload: Signal['payload']) => {
      const { error } = await client.from('quiz_proctor_signals').insert({ attempt_id: attemptId, sender_id: userId, recipient_id: peerId, kind, payload })
      if (error && alive) setStatus(`Live monitoring setup failed: ${error.message}`)
    }
    sendSignalRef.current = send
    const handle = async (signal: Signal) => {
      if (!alive || signal.attempt_id !== attemptId || signal.sender_id !== peerId || seenSignals.current.has(signal.id)) return
      seenSignals.current.add(signal.id)
      try {
        if (signal.kind === 'offer' && mode === 'teacher') {
          await peer.setRemoteDescription(signal.payload as RTCSessionDescriptionInit)
          remoteDescriptionReady = true
          for (const candidate of queuedCandidates.current.splice(0)) await peer.addIceCandidate(candidate)
          const answer = await peer.createAnswer()
          await peer.setLocalDescription(answer)
          await send('answer', answer)
          setStatus('Connecting to the student…')
        } else if (signal.kind === 'answer' && mode === 'student') {
          await peer.setRemoteDescription(signal.payload as RTCSessionDescriptionInit)
          remoteDescriptionReady = true
          for (const candidate of queuedCandidates.current.splice(0)) await peer.addIceCandidate(candidate)
        } else if (signal.kind === 'ice') {
          const candidate = signal.payload as RTCIceCandidateInit
          if (remoteDescriptionReady) await peer.addIceCandidate(candidate)
          else queuedCandidates.current.push(candidate)
        } else if (signal.kind === 'event' && mode === 'teacher') {
          const eventPayload = signal.payload as Record<string, unknown>
          const message = typeof eventPayload.message === 'string' ? eventPayload.message : 'Automated proctoring event'
          setLatestFlag(message)
        } else if (signal.kind === 'end' && mode === 'student') {
          setStatus('The teacher ended live monitoring. Your attempt is still active.')
        }
        await client.from('quiz_proctor_signals').delete().eq('id', signal.id)
      } catch (cause) {
        if (alive) setStatus(`Live monitoring could not connect: ${cause instanceof Error ? cause.message : 'connection error'}`)
      }
    }

    peer.onicecandidate = event => {
      if (event.candidate) void send('ice', event.candidate.toJSON())
    }
    const channel = client.channel(`quiz-proctor-${attemptId}-${mode}-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'quiz_proctor_signals', filter: `recipient_id=eq.${userId}` }, event => { void handle(event.new as Signal) })
      .subscribe(state => { if (state === 'CHANNEL_ERROR' && alive) setStatus('Realtime signaling is unavailable. Apply Supabase SQL steps 41 and 82, then retry.') })

    const loadPending = async () => {
      const { data, error } = await client.from('quiz_proctor_signals').select('*').eq('attempt_id', attemptId).eq('recipient_id', userId).order('created_at')
      if (error) { if (alive) setStatus(`Live monitoring signaling is unavailable. Check SQL step 82: ${error.message}`); return }
      for (const signal of (data ?? []) as Signal[]) await handle(signal)
    }
    const start = async () => {
      await new Promise<void>(resolve => { if (channel.state === 'joined') resolve(); else { const check = window.setInterval(() => { if (channel.state === 'joined') { window.clearInterval(check); resolve() } }, 100); window.setTimeout(() => { window.clearInterval(check); resolve() }, 5000) } })
      if (!alive) return
      if (mode === 'student') {
        const offer = await peer.createOffer()
        await peer.setLocalDescription(offer)
        await send('offer', offer)
      }
      await loadPending()
      const poll = window.setInterval(() => { void loadPending() }, 2500)
      return () => window.clearInterval(poll)
    }
    let stopPolling: (() => void) | undefined
    void start().then(stop => { stopPolling = stop })
    return () => {
      alive = false
      stopPolling?.()
      void client.removeChannel(channel)
      if (mode === 'teacher') void send('end', {})
      if (sendSignalRef.current === send) sendSignalRef.current = null
      peer.ontrack = null
      peer.onicecandidate = null
      peer.close()
      pcRef.current = null
    }
  }, [attemptId, mode, peerId, stream, userId])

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
      if (mode === 'student' && code !== 'face_check_unavailable') {
        void supabase?.rpc('record_quiz_proctor_flag', { target_attempt: attemptId, target_code: code, target_message: message })
          .then(({ data, error }) => {
            if (error) { if (alive) setStatus(`Flag could not be recorded. Confirm SQL step 79 is applied. ${error.message}`); return }
            const result = data as { flag_count?: number; locked?: boolean }
            if (typeof result.flag_count === 'number') onFlagRef.current?.(result.flag_count, result.locked === true)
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
    {mode === 'teacher' && remoteStream && <button type="button" className="quiz-proctor-audio-button" onClick={toggleTeacherAudio}>{teacherAudioEnabled ? <Mic size={14} /> : <MicOff size={14} />}{teacherAudioEnabled ? 'Mute student audio' : 'Enable student audio'}</button>}
    {mode === 'teacher' && !remoteStream && <p className="quiz-proctor-help"><ShieldAlert size={14} /> Live video depends on the student allowing camera and microphone access and the network allowing WebRTC. This session is not recorded.</p>}
    {mode === 'teacher' && latestFlag && <p className="quiz-proctor-flag" role="status"><ShieldAlert size={14} /> {latestFlag}</p>}
    {mode === 'student' && latestFlag && <p className="quiz-proctor-help" role="status"><ShieldAlert size={14} /> {latestFlag}</p>}
  </div>
}
