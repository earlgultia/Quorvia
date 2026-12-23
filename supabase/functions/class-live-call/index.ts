import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { AccessToken, RoomServiceClient } from 'https://esm.sh/livekit-server-sdk@2.20.1'

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const livekitUrl = (Deno.env.get('LIVEKIT_URL') ?? '').trim()
const livekitKey = Deno.env.get('LIVEKIT_API_KEY') ?? ''
const livekitSecret = Deno.env.get('LIVEKIT_API_SECRET') ?? ''
const configuredOrigin = (Deno.env.get('APP_ORIGIN') ?? '').trim()
const appOrigin = (() => { try { return configuredOrigin ? new URL(configuredOrigin).origin : '' } catch { return '' } })()
const corsHeaders = { 'Access-Control-Allow-Origin': appOrigin, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const safeErrorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))
  .replace(/(authorization|api[_ -]?secret|token)\s*[:=]\s*[^,\s]+/gi, '$1=[redacted]')
function safeErrorChain(error: unknown): string[] {
  const details: string[] = []
  let current: unknown = error
  for (let depth = 0; depth < 4 && current != null; depth++) {
    if (current instanceof Error) {
      details.push(`${current.name}: ${safeErrorMessage(current)}`)
      current = current.cause
    } else if (typeof current === 'object') {
      const item = current as { message?: unknown; code?: unknown; cause?: unknown }
      const message = typeof item.message === 'string' ? item.message : ''
      const code = typeof item.code === 'string' ? item.code : ''
      details.push([code, safeErrorMessage(message || 'Request failed')].filter(Boolean).join(': '))
      current = item.cause
    } else {
      details.push(safeErrorMessage(current))
      break
    }
  }
  return details
}

function missingConfiguration(): string[] {
  return [
    !supabaseUrl && 'SUPABASE_URL',
    !anonKey && 'SUPABASE_ANON_KEY',
    !serviceRoleKey && 'SUPABASE_SERVICE_ROLE_KEY',
    !livekitUrl && 'LIVEKIT_URL',
    !livekitKey && 'LIVEKIT_API_KEY',
    !livekitSecret && 'LIVEKIT_API_SECRET',
    !appOrigin && 'APP_ORIGIN',
  ].filter((name): name is string => Boolean(name))
}

const handleRequest = async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405)
  const missing = missingConfiguration()
  if (missing.length) return reply({ error: `Live class server setup is incomplete. Missing Supabase Edge Function configuration: ${missing.join(', ')}. Set the LiveKit values and APP_ORIGIN as Supabase secrets, then redeploy this function.` }, 503)
  if (request.headers.get('origin') !== appOrigin) return reply({ error: 'Origin not allowed.' }, 403)
  const livekitHttpUrl = livekitUrl.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:')
  try {
    const parsedLivekitUrl = new URL(livekitHttpUrl)
    if (!['https:', 'http:'].includes(parsedLivekitUrl.protocol) || !parsedLivekitUrl.host) throw new Error()
  } catch {
    return reply({ error: 'LIVEKIT_URL is invalid. Use the LiveKit server URL, for example wss://your-project.livekit.cloud.' }, 503)
  }

  const bearer = request.headers.get('Authorization') ?? ''
  const jwt = bearer.startsWith('Bearer ') ? bearer.slice(7) : ''
  if (!jwt) return reply({ error: 'Sign in before joining a live class.' }, 401)
  const caller = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: authData, error: authError } = await caller.auth.getUser(jwt)
  if (authError || !authData.user) return reply({ error: 'Your session could not be verified. Sign in again.' }, 401)
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })

  let input: Record<string, unknown>
  try { const body: unknown = await request.json(); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); input = body as Record<string, unknown> }
  catch { return reply({ error: 'The live class request is invalid.' }, 400) }
  const mode = input.mode
  const classId = typeof input.classId === 'string' ? input.classId : ''
  const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
  const userId = authData.user.id
  if (mode === 'quiz_join') {
    const attemptId = typeof input.attemptId === 'string' ? input.attemptId : ''
    if (!attemptId || !/^[0-9a-f-]{36}$/i.test(attemptId)) return reply({ error: 'A valid assessment attempt is required.' }, 400)
    const [{ data: profile, error: profileError }, { data: attempt, error: attemptError }] = await Promise.all([
      admin.from('profiles').select('role,is_active,first_name,middle_name,last_name').eq('id', userId).maybeSingle(),
      admin.from('quiz_attempts').select('id,quiz_id,student_id,status').eq('id', attemptId).maybeSingle(),
    ])
    if (profileError || attemptError) return reply({ error: 'Could not verify assessment access.' }, 500)
    if (!profile?.is_active) return reply({ error: 'This account is not active.' }, 403)
    if (!attempt || attempt.status !== 'in_progress') return reply({ error: 'This assessment attempt is no longer active.' }, 410)
    const { data: quiz, error: quizError } = await admin.from('quizzes').select('id,class_id,author_id,activity_type,published_at').eq('id', attempt.quiz_id).maybeSingle()
    if (quizError) return reply({ error: 'Could not verify assessment enrollment.' }, 500)
    if (!quiz || quiz.published_at === null || !['quiz', 'exam'].includes(quiz.activity_type)) return reply({ error: 'This published assessment is unavailable.' }, 404)
    const [{ data: classroom, error: classError }, { data: enrollment, error: enrollmentError }] = await Promise.all([
      admin.from('classes').select('id,teacher_id,is_active,archived_at').eq('id', quiz.class_id).maybeSingle(),
      profile.role === 'student' && attempt.student_id === userId
        ? admin.from('class_enrollments').select('id').eq('class_id', quiz.class_id).eq('student_id', userId).eq('status', 'enrolled').maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ])
    if (enrollmentError) return reply({ error: 'Could not verify assessment enrollment.' }, 500)
    if (classError) return reply({ error: 'Could not verify the assessment class.' }, 500)
    if (!classroom?.is_active || classroom.archived_at) return reply({ error: 'This class is not active.' }, 403)
    const isTeacher = profile.role === 'teacher' && quiz.author_id === userId && classroom.teacher_id === userId
    const isStudent = profile.role === 'student' && attempt.student_id === userId && Boolean(enrollment)
    if (!isTeacher && !isStudent) return reply({ error: 'Only the assigned teacher and the student taking this attempt can join its live monitor.' }, 403)

    const roomName = `qv-assessment-${attemptId}`
    const roomApi = new RoomServiceClient(livekitHttpUrl, livekitKey, livekitSecret)
    try {
      const existingRooms = await roomApi.listRooms([roomName])
      if (!existingRooms.some(room => room.name === roomName)) {
        try { await roomApi.createRoom({ name: roomName, emptyTimeout: 120, maxParticipants: 2 }) }
        catch (createError) {
          const roomsAfterCreate = await roomApi.listRooms([roomName])
          if (!roomsAfterCreate.some(room => room.name === roomName)) throw createError
        }
      }
    } catch (cause) {
      console.error('LiveKit assessment room setup failed', { cause: safeErrorChain(cause) })
      return reply({ error: 'Could not prepare the assessment monitoring room. Check the LiveKit project credentials and function logs.' }, 502)
    }

    const displayName = [profile.first_name, profile.middle_name, profile.last_name]
      .filter((part): part is string => typeof part === 'string' && Boolean(part.trim())).join(' ').trim()
      || authData.user.email?.split('@')[0]
      || (isTeacher ? 'Teacher' : 'Student')
    const access = new AccessToken(livekitKey, livekitSecret, { identity: userId, name: displayName, ttl: '6h' })
    access.addGrant({ roomJoin: true, room: roomName, canPublish: isStudent, canSubscribe: isTeacher, canPublishData: false, canPublishSources: isStudent ? ['camera', 'microphone'] : [] })
    return reply({ token: await access.toJwt(), serverUrl: livekitUrl, attemptId })
  }
  if (!['start', 'join', 'end'].includes(String(mode)) || !classId) return reply({ error: 'Choose a valid class action.' }, 400)

  const [{ data: profile, error: profileError }, { data: classroom, error: classError }] = await Promise.all([
    admin.from('profiles').select('role,is_active,first_name,middle_name,last_name').eq('id', userId).maybeSingle(),
    admin.from('classes').select('id,teacher_id,is_active,archived_at').eq('id', classId).maybeSingle(),
  ])
  if (profileError || classError) return reply({ error: 'Could not verify your class access.' }, 500)
  if (!profile?.is_active || !classroom?.is_active || classroom.archived_at) return reply({ error: 'This account or class is not active.' }, 403)
  const isTeacher = profile.role === 'teacher' && classroom.teacher_id === userId
  if (mode === 'start' || mode === 'end') {
    if (!isTeacher) return reply({ error: 'Only the teacher assigned to this class can manage its live room.' }, 403)
  } else if (!isTeacher && profile.role !== 'student') return reply({ error: 'Only an enrolled student or the assigned teacher can join this room.' }, 403)

  if (mode === 'join') {
    const { data: enrollment, error } = await admin.from('class_enrollments').select('id').eq('class_id', classId).eq('student_id', userId).eq('status', 'enrolled').maybeSingle()
    if (error) return reply({ error: 'Could not verify class enrollment.' }, 500)
    if (!isTeacher && !enrollment) return reply({ error: 'You must be enrolled in this class to join its live room.' }, 403)
  }

  const roomApi = new RoomServiceClient(livekitHttpUrl, livekitKey, livekitSecret)
  let session: { id: string; room_name: string }
  if (mode === 'start') {
    const { data: existing, error: findError } = await admin.from('class_live_sessions').select('id,room_name').eq('class_id', classId).is('ended_at', null).maybeSingle()
    if (findError) return reply({ error: 'Could not check the current class session. Apply SQL step 78.' }, 500)
    if (existing) {
      // The teacher may have started the room from another tab or device.
      // Starting again should reopen that active room instead of failing.
      session = existing
    } else {
      session = { id: crypto.randomUUID(), room_name: `qv-${crypto.randomUUID()}` }
      try { await roomApi.createRoom({ name: session.room_name, emptyTimeout: 300, maxParticipants: 100 }) }
      catch (cause) {
        const detail = safeErrorMessage(cause)
        const status = detail.match(/\b(401|403|404|409|429|5\d\d)\b/)?.[1]
        const errorChain = safeErrorChain(cause)
        const authRejected = /unauthorized|invalid token/i.test(errorChain.join(' '))
        console.error('LiveKit createRoom failed', { status: status ?? (authRejected ? 'unauthorized' : 'unknown'), cause: errorChain })
        const hint = authRejected || status === '401' || status === '403'
          ? 'LiveKit rejected authentication. Confirm the API key and secret are a matching pair from this same LiveKit project.'
          : status === '404'
            ? 'LiveKit could not find this project URL. Copy the WebSocket Project URL from that same LiveKit project.'
            : status === '429'
              ? 'LiveKit rate-limited room creation. Wait briefly and try again.'
              : 'LiveKit did not return an HTTP response. Verify the project URL and inspect the low-level cause in Supabase Dashboard → Edge Functions → class-live-call → Logs.'
        const label = authRejected ? ' (LiveKit authentication failed)' : status ? ` (LiveKit HTTP ${status})` : ''
        return reply({ error: `Could not create the video room${label}. ${hint}` }, 502)
      }
      const { error: insertError } = await admin.from('class_live_sessions').insert({ id: session.id, class_id: classId, teacher_id: userId, room_name: session.room_name })
      if (insertError) {
        try { await roomApi.deleteRoom(session.room_name) } catch { /* best-effort cleanup of the losing room */ }
        if (insertError.code !== '23505') return reply({ error: 'Could not save the live class session. Apply SQL step 78 and try again.' }, 500)
        const { data: winner, error: winnerError } = await admin.from('class_live_sessions')
          .select('id,room_name').eq('class_id', classId).is('ended_at', null).maybeSingle()
        if (winnerError || !winner) return reply({ error: 'Another start request changed the live session at the same time. Refresh the class and try again.' }, 409)
        // A parallel tab/device won the unique active-session insert. Reuse that
        // session so the teacher is not left with an error after a successful start.
        session = winner
      }
    }
  } else {
    if (!sessionId) return reply({ error: 'This live class session is no longer available.' }, 400)
    const { data, error } = await admin.from('class_live_sessions').select('id,room_name').eq('id', sessionId).eq('class_id', classId).is('ended_at', null).maybeSingle()
    if (error) return reply({ error: 'Could not check the live class session. Apply SQL step 78.' }, 500)
    if (!data) {
      if (mode === 'end') {
        const { data: endedSession, error: endedLookupError } = await admin.from('class_live_sessions')
          .select('id,ended_at').eq('id', sessionId).eq('class_id', classId).maybeSingle()
        if (!endedLookupError && endedSession?.ended_at) return reply({ ended: true, alreadyEnded: true })
      }
      return reply({ error: 'The teacher has ended this live class.' }, 410)
    }
    session = data
    if (mode === 'end') {
      try { await roomApi.deleteRoom(session.room_name) } catch (cause) {
        const detail = safeErrorMessage(cause)
        const status = detail.match(/\b(401|403|404|409|429|5\d\d)\b/)?.[1]
        let roomAlreadyRemoved = false
        if (status === '404') {
          try {
            const rooms = await roomApi.listRooms([session.room_name])
            roomAlreadyRemoved = !rooms.some(room => room.name === session.room_name)
          } catch { /* Keep the failure if LiveKit cannot confirm the room is gone. */ }
        }
        if (!roomAlreadyRemoved) {
          console.error('LiveKit deleteRoom failed', { status: status ?? 'unknown', cause: safeErrorChain(cause) })
          return reply({ error: `Could not disconnect participants${status ? ` (LiveKit HTTP ${status})` : ''}. Check the LiveKit API key/secret pair and the function logs in Supabase Dashboard → Edge Functions → class-live-call → Logs.` }, 502)
        }
        // Another teacher device already removed the room. Confirming it is
        // absent makes ending the same session idempotent across devices.
      }
      const { error: endError } = await admin.from('class_live_sessions').update({ ended_at: new Date().toISOString() }).eq('id', session.id).is('ended_at', null)
      if (endError) return reply({ error: 'The room was disconnected, but the session status could not be updated. Refresh the page.' }, 500)
      return reply({ ended: true })
    }
  }

  const participantName = [profile.first_name, profile.middle_name, profile.last_name].filter((part): part is string => typeof part === 'string' && Boolean(part.trim())).join(' ').trim()
    || authData.user.email?.split('@')[0]
    || (isTeacher ? 'Teacher' : 'Student')
  const access = new AccessToken(livekitKey, livekitSecret, { identity: userId, name: participantName, ttl: '10m' })
  access.addGrant({ roomJoin: true, room: session.room_name, canPublish: true, canSubscribe: true, canPublishData: true, roomAdmin: isTeacher })
  return reply({ token: await access.toJwt(), serverUrl: livekitUrl, sessionId: session.id })
}

Deno.serve(async request => {
  try {
    return await handleRequest(request)
  } catch (error) {
    console.error('class-live-call failed', error)
    return reply({ error: 'The live-class server encountered an unexpected error. Check the Supabase Edge Function logs, LiveKit credentials, and SQL step 78.' }, 500)
  }
})
