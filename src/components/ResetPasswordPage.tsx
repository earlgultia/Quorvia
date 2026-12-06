import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'

const schema = z.object({ password: z.string().min(10, 'Use at least 10 characters.'), confirm: z.string() }).refine(v => v.password === v.confirm, { message: 'Passwords do not match.', path: ['confirm'] })
type Values = z.infer<typeof schema>
export function ResetPasswordPage({ hasSession }: { hasSession: boolean }) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) })
  if (!hasSession) return <Navigate to="/" replace />
  const submit = handleSubmit(async ({ password }) => {
    if (!supabase) return
    setBusy(true); setError(''); setMessage('')
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (updateError) setError(updateError.message)
    else { setMessage('Password updated. You can continue to your workspace.'); window.setTimeout(() => navigate('/'), 900) }
  })
  return <main className="reset-page"><form className="reset-card" onSubmit={submit}><div className="auth-overline">ACCOUNT SECURITY</div><h1>Set a new password</h1><p>Choose a strong password with at least 10 characters.</p><label>New password<Input type="password" autoComplete="new-password" {...register('password')} /></label>{errors.password && <span className="field-error">{errors.password.message}</span>}<label>Confirm password<Input type="password" autoComplete="new-password" {...register('confirm')} /></label>{errors.confirm && <span className="field-error">{errors.confirm.message}</span>}{error && <div className="form-alert">{error}</div>}{message && <div className="form-success">{message}</div>}<Button className="submit-button" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</Button></form></main>
}
