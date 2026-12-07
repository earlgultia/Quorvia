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

  let input: Record<string, unknown>
  try { input = await request.json() } catch { return reply({ error: 'Request body must be valid JSON.' }, 400) }
  const firstName = typeof input.first_name === 'string' ? input.first_name.trim() : ''
  const lastName = typeof input.last_name === 'string' ? input.last_name.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const role = input.role
  if (firstName.length < 1 || firstName.length > 80 || lastName.length < 1 || lastName.length > 80) return reply({ error: 'First and last name must each be 1–80 characters.' }, 400)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply({ error: 'Enter a valid email address.' }, 400)
  if (role !== 'teacher') return reply({ error: 'Only super admins can invite teacher accounts. Students should use Create account.' }, 400)

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { first_name: firstName, last_name: lastName },
    redirectTo: appOrigin,
  })
  if (inviteError || !invited.user) return reply({ error: inviteError?.message ?? 'Could not create the invitation.' }, 400)

  // The auth.users trigger from step 2 creates the profile during invitation.
  const { error: roleError } = await admin.from('profiles').update({ role }).eq('id', invited.user.id)
  if (roleError) return reply({ error: 'The invite was sent, but account role setup failed. Ask an administrator to correct the new profile.' }, 500)
  await admin.from('audit_logs').insert({
    actor_id: callerData.user.id,
    action: 'account_invited',
    entity_type: 'profile',
    entity_id: invited.user.id,
    details: { role, email },
  })
  return reply({ invited: true, role })
})


