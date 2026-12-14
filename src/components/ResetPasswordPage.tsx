import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'

const schema = z.object({ password: z.string().min(10, 'Use at least 10 characters.'), confirm: z.string() }).refine(v => v.password === v.confirm, { message: 'Passwords do not match.', path: ['confirm'] })
type Values = z.infer<typeof schema>
export function ResetPasswordPage({ hasSession }: { hasSession: boolean }) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const navigate = useNavigate()
  const { register, handleSubmit, watch, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), mode: 'onChange' })
  const passwordValue = watch('password') ?? ''
  const confirmValue = watch('confirm') ?? ''
  if (!hasSession) return <Navigate to="/" replace />
  const submit = handleSubmit(async ({ password }) => {
    if (!supabase) { setError('Password services are unavailable. Refresh the page and try again.'); return }
    setBusy(true); setError(''); setMessage('')
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      setMessage('Password updated. You can continue to your workspace.')
      window.setTimeout(() => navigate('/'), 900)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update your password. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  })
  return <section className="reset-page"><div className="reset-settings-shell"><Link className="reset-back-link" to="/profile">Back to profile</Link><form className="reset-card" onSubmit={submit}><div className="auth-overline">ACCOUNT SECURITY</div><h1>Set a new password</h1><p>Choose a strong password with at least 10 characters.</p><label>New password<div className="reset-password-field"><Input type={showPassword ? 'text' : 'password'} autoComplete="new-password" {...register('password')} /><button type="button" className="reset-password-toggle" aria-label={showPassword ? 'Hide new password' : 'Show new password'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>{passwordValue && <p className={`password-requirement ${passwordValue.length >= 10 ? 'met' : ''}`} role="status">{passwordValue.length >= 10 ? 'Password meets the 10-character minimum.' : `${10 - passwordValue.length} more characters needed.`}</p>}{errors.password && <span className="field-error">{errors.password.message}</span>}<label>Confirm password<div className="reset-password-field"><Input type={showConfirm ? 'text' : 'password'} autoComplete="new-password" {...register('confirm')} /><button type="button" className="reset-password-toggle" aria-label={showConfirm ? 'Hide confirmation password' : 'Show confirmation password'} aria-pressed={showConfirm} onClick={() => setShowConfirm(value => !value)}>{showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>{confirmValue && <p className={`password-requirement ${confirmValue === passwordValue ? 'met' : ''}`} role="status">{confirmValue === passwordValue ? 'Passwords match.' : 'Passwords do not match yet.'}</p>}{errors.confirm && <span className="field-error">{errors.confirm.message}</span>}{error && <div className="form-alert" role="alert">{error}</div>}{message && <div className="form-success" role="status">{message}</div>}<Button className="submit-button" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</Button></form></div></section>
}
