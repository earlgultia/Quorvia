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

async function removeStorageObjects(admin: ReturnType<typeof createClient>, bucket: string, paths: string[]) {
  const uniquePaths = [...new Set(paths.filter(Boolean))]
  for (let index = 0; index < uniquePaths.length; index += 100) {
    const { error } = await admin.storage.from(bucket).remove(uniquePaths.slice(index, index + 100))
    if (error) throw new Error(`Could not remove account files from ${bucket}. ${error.message}`)
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405)
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !appOrigin) return reply({ error: 'The account deletion function is missing required server configuration.' }, 500)
  if (request.headers.get('origin') !== appOrigin) return reply({ error: 'Origin not allowed.' }, 403)

  const authorization = request.headers.get('Authorization')
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!token) return reply({ error: 'Sign in before deleting your account.' }, 401)

  const callerClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token)
  if (callerError || !callerData.user?.email) return reply({ error: 'Your active session could not be verified.' }, 401)

  let input: Record<string, unknown>
  try { input = await request.json() } catch { return reply({ error: 'Request body must be valid JSON.' }, 400) }
  const password = typeof input.password === 'string' ? input.password : ''
  if (!password || password.length > 1024) return reply({ error: 'Enter your account password to continue.' }, 400)

  // Verify the password in an isolated, non-persistent Auth client so this
  // step-up check does not replace the active device session in the browser.
  const verifier = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  const { data: verified, error: verifyError } = await verifier.auth.signInWithPassword({ email: callerData.user.email, password })
  if (verifyError || verified.user?.id !== callerData.user.id) return reply({ error: 'The password is incorrect.' }, 401)
  await verifier.auth.signOut({ scope: 'local' })

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: profile, error: profileError } = await admin.from('profiles')
    .select('role,is_active,avatar_url').eq('id', callerData.user.id).maybeSingle()
  if (profileError || !profile || !profile.is_active) return reply({ error: 'Could not verify your active Quorvia profile.' }, 403)
  if (profile.role === 'super_admin') {
    const { count, error: adminCountError } = await admin.from('profiles')
      .select('id', { count: 'exact', head: true }).eq('role', 'super_admin').eq('is_active', true)
    if (adminCountError) return reply({ error: 'Could not check system ownership. No changes were made.' }, 500)
    if ((count ?? 0) <= 1) return reply({ error: 'The last active Super Admin cannot delete this account. Create another active Super Admin first.' }, 409)
  }

  const userId = callerData.user.id
  const storedAvatarPath = profile.avatar_url?.split('?')[0]
  const avatarPaths = storedAvatarPath === `${userId}/profile.webp` || storedAvatarPath === `${userId}/profile.jpg`
    ? [`${userId}/profile.webp`, `${userId}/profile.jpg`] : []
  const { data: ownedClasses, error: classesError } = await admin.from('classes').select('id').eq('teacher_id', userId)
  if (classesError) return reply({ error: 'Could not prepare your class data for deletion. No files or account data were removed.' }, 500)
  const classIds = (ownedClasses ?? []).map(row => row.id as string)
  const materialPaths: string[] = []
  const submissionPaths: string[] = []

  const { data: ownSubmissions, error: ownSubmissionsError } = await admin.from('assignment_submissions')
    .select('storage_path').eq('student_id', userId).not('storage_path', 'is', null)
  if (ownSubmissionsError) return reply({ error: 'Could not prepare your uploaded files for deletion. No files or account data were removed.' }, 500)
  submissionPaths.push(...(ownSubmissions ?? []).map(row => row.storage_path as string))

  const { data: ownDraftFiles, error: ownDraftFilesError } = await admin.from('assignment_submission_drafts')
    .select('storage_path').eq('student_id', userId).not('storage_path', 'is', null)
  if (ownDraftFilesError) return reply({ error: 'Could not prepare your saved assignment files for deletion. No files or account data were removed.' }, 500)
  submissionPaths.push(...(ownDraftFiles ?? []).map(row => row.storage_path as string))

  if (classIds.length) {
    const { data: materials, error: materialsError } = await admin.from('class_materials')
      .select('storage_path').in('class_id', classIds).not('storage_path', 'is', null)
    if (materialsError) return reply({ error: 'Could not prepare class materials for deletion. No files or account data were removed.' }, 500)
    materialPaths.push(...(materials ?? []).map(row => row.storage_path as string))

    const { data: assignments, error: assignmentsError } = await admin.from('assignments').select('id').in('class_id', classIds)
    if (assignmentsError) return reply({ error: 'Could not prepare class submissions for deletion. No files or account data were removed.' }, 500)
    const assignmentIds = (assignments ?? []).map(row => row.id as string)
    if (assignmentIds.length) {
      const { data: classSubmissions, error: classSubmissionsError } = await admin.from('assignment_submissions')
        .select('storage_path').in('assignment_id', assignmentIds).not('storage_path', 'is', null)
      if (classSubmissionsError) return reply({ error: 'Could not prepare class submissions for deletion. No files or account data were removed.' }, 500)
      submissionPaths.push(...(classSubmissions ?? []).map(row => row.storage_path as string))

      const { data: classDraftFiles, error: classDraftFilesError } = await admin.from('assignment_submission_drafts')
        .select('storage_path').in('assignment_id', assignmentIds).not('storage_path', 'is', null)
      if (classDraftFilesError) return reply({ error: 'Could not prepare saved classwork files for deletion. No files or account data were removed.' }, 500)
      submissionPaths.push(...(classDraftFiles ?? []).map(row => row.storage_path as string))
    }
  }

  try {
    await removeStorageObjects(admin, 'class-materials', materialPaths)
    await removeStorageObjects(admin, 'assignment-submissions', submissionPaths)
    if (avatarPaths.length) await removeStorageObjects(admin, 'profile-avatars', avatarPaths)
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : 'Could not remove your uploaded files. No account data was deleted.' }, 500)
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId)
  if (deleteError) return reply({ error: `Your uploaded files were removed, but Supabase could not delete the account. Apply SQL step 40 and retry. ${deleteError.message}` }, 500)
  return reply({ deleted: true })
})
