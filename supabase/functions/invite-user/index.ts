import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const configuredAppUrl = (Deno.env.get('APP_ORIGIN') ?? '').trim()
const appOrigin = (() => {
  try { return configuredAppUrl ? new URL(configuredAppUrl).origin : '' }
  catch { return '' }
})()
const corsHeaders = {
  'Access-Control-Allow-Origin': appOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405)
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !appOrigin) return reply({ error: 'The invite function is missing required server configuration.' }, 500)
  if (request.headers.get('origin') !== appOrigin) return reply({ error: 'Origin not allowed.' }, 403)

  const authorization = request.headers.get('Authorization')
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!token) return reply({ error: 'Sign in as a super admin to invite accounts.' }, 401)

  const callerClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token)
  if (callerError || !callerData.user) return reply({ error: 'Your session could not be verified.' }, 401)

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: callerProfile, error: profileError } = await admin.from('profiles')
    .select('role,is_active').eq('id', callerData.user.id).maybeSingle()
  if (profileError) return reply({ error: 'Could not verify administrator access.' }, 500)
  if (callerProfile?.role !== 'super_admin' || !callerProfile.is_active) return reply({ error: 'Active super-admin access is required.' }, 403)

  let body: unknown
  try { body = await request.json() } catch { return reply({ error: 'Request body must be valid JSON.' }, 400) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return reply({ error: 'Request body must be a JSON object containing the teacher details.' }, 400)
  }
  const input = body as Record<string, unknown>
  const firstName = typeof input.first_name === 'string' ? input.first_name.trim() : ''
  const lastName = typeof input.last_name === 'string' ? input.last_name.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const role = input.role
  if (firstName.length < 1 || firstName.length > 80 || lastName.length < 1 || lastName.length > 80) return reply({ error: 'First and last name must each be 1–80 characters.' }, 400)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply({ error: 'Enter a valid email address.' }, 400)
  if (role !== 'teacher') return reply({ error: 'Only super admins can invite teacher accounts. Students should use Create account.' }, 400)

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    // Some Auth/database combinations invoke the profile trigger before invited_at
    // is populated. Supplying a temporary ID lets the student-ID constraint pass;
    // it is removed immediately after the profile is assigned the teacher role.
    data: {
      first_name: firstName,
      last_name: lastName,
      student_number: `INVITED-${crypto.randomUUID()}`,
    },
    redirectTo: `${appOrigin}/reset-password`,
  })
  if (inviteError || !invited.user) {
    const message = inviteError?.message ?? 'Could not create the invitation.'
    const triggerHint = /database error saving new user/i.test(message)
      ? ' Check that Supabase SQL step 09 has been applied so auth.users creates teacher profiles correctly.'
      : ''
    return reply({ error: `${message}${triggerHint}` }, 400)
  }

  // Normalize the profile after Auth completes. Upsert also repairs a missing
  // profile if a project has a stale or absent on_auth_user_created trigger.
  const { data: teacherProfile, error: roleError } = await admin.from('profiles')
    .upsert({
      id: invited.user.id,
      role,
      first_name: firstName,
      middle_name: '',
      last_name: lastName,
      student_number: null,
    }, { onConflict: 'id' }).select('id').maybeSingle()
  if (roleError || !teacherProfile) {
    return reply({ error: 'The invitation was created, but the teacher profile could not be completed. Check SQL step 09 and the profile trigger before resending.' }, 500)
  }
  await admin.from('audit_logs').insert({
    actor_id: callerData.user.id,
    action: 'account_invited',
    entity_type: 'profile',
    entity_id: invited.user.id,
    details: { role, email },
  })
  return reply({ invited: true, role })
})


