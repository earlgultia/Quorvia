import { useState } from 'react'
import { ArrowRight, BookOpen, GraduationCap, ShieldCheck } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { supabase } from '../lib/supabase'

type Props = { error: string; onError: (message: string) => void }
const schema = z.object({ email: z.email('Enter a valid email address.'), password: z.string().min(6, 'Password must be at least 6 characters.'), studentNumber: z.string().optional(), firstName: z.string().optional(), middleName: z.string().optional(), lastName: z.string().optional() })
type FormValues = z.infer<typeof schema>

export function AuthScreen({ error, onError }: Props) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [resetSent, setResetSent] = useState(false)
  const { register, handleSubmit, watch, setError, formState: { errors } } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '', studentNumber: '', firstName: '', middleName: '', lastName: '' } })
  const emailValue = watch('email')
  const submit = handleSubmit(async values => {
    if (!supabase) return
    if (mode === 'signup') {
      if (!values.studentNumber?.trim()) { setError('studentNumber', { message: 'Enter the Student ID shown on your school ID.' }); return }
      if (!values.firstName?.trim()) { setError('firstName', { message: 'Enter your first name.' }); return }
      if (!values.lastName?.trim()) { setError('lastName', { message: 'Enter your last name.' }); return }
    }
    setBusy(true); onError(''); setNotice('')
    try {
      if (mode === 'signin') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: values.email, password: values.password })
        if (authError) throw authError
      } else {
        const { data, error: authError } = await supabase.auth.signUp({ email: values.email, password: values.password, options: { data: { student_number: values.studentNumber?.trim().toUpperCase(), first_name: values.firstName?.trim(), middle_name: values.middleName?.trim() || '', last_name: values.lastName?.trim() } } })
        if (authError) throw authError
        if (!data.session) setNotice('Check your email to confirm your account, then sign in here.')
      }
    } catch (e) { onError(e instanceof Error ? e.message : 'Authentication failed. Please try again.') }
    finally { setBusy(false) }
  })
  const requestReset = async () => {
    const email = emailValue.trim()
    if (!email || !z.email().safeParse(email).success) { onError('Enter a valid email address first.'); return }
    if (!supabase) return
    onError(''); setBusy(true)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
    setBusy(false)
    if (resetError) onError(resetError.message)
    else { setResetSent(true); setNotice('If an account exists for that address, a password reset link is on its way.') }
  }
  return <div className="auth-layout"><section className="auth-story"><div className="brand brand-light"><div className="brand-icon"><GraduationCap size={20} /></div><div><strong>quorvia</strong><span>LEARNING PLATFORM</span></div></div><div className="story-copy"><div className="eyebrow"><span /> A clearer way to learn</div><h1>Smarter classes.<br /><em>Better learning.</em></h1><p>Your classes, assessments, and academic progress together in one secure space.</p><div className="story-visual"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="visual-card visual-card-main"><div className="visual-cap"><GraduationCap size={25} /></div><span>YOUR LEARNING JOURNEY</span><strong>One place to move forward.</strong><div className="visual-progress"><i /></div></div><div className="visual-card visual-card-float"><div className="float-icon"><BookOpen size={17} /></div><div><small>LEARNING SPACE</small><b>Ready when you are</b></div><ArrowRight size={17} /></div></div></div><div className="story-footer"><span>01</span> LEARNING, MADE CLEARER <span className="footer-line" /></div></section><section className="auth-panel"><div className="auth-panel-inner"><div className="auth-overline">WELCOME TO QUORVIA</div><h2>{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2><p className="auth-subtitle">{mode === 'signin' ? 'Sign in to continue to your learning workspace.' : 'Create a student account using the name and Student ID shown on your school records.'}</p><div className="auth-tabs"><button className={mode === 'signin' ? 'selected' : ''} onClick={() => { setMode('signin'); onError(''); setNotice('') }}>Sign in</button><button className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); onError(''); setNotice('') }}>Create account</button></div><form onSubmit={submit} className="auth-form">{mode === 'signup' && <div className="signup-fields"><label className="student-id-field">Student ID<input required maxLength={50} autoComplete="off" {...register('studentNumber')} placeholder="As shown on your school ID" /><small>As on your school ID. Your teacher uses it to find you in class records.</small>{errors.studentNumber && <span className="field-error">{errors.studentNumber.message}</span>}</label><label>First name<input required autoComplete="given-name" {...register('firstName')} placeholder="Jordan" />{errors.firstName && <span className="field-error">{errors.firstName.message}</span>}</label><label>Last name<input required autoComplete="family-name" {...register('lastName')} placeholder="Lee" />{errors.lastName && <span className="field-error">{errors.lastName.message}</span>}</label><label>Middle name <span className="optional-label">OPTIONAL</span><input autoComplete="additional-name" {...register('middleName')} placeholder="Middle name" /></label></div>}<label>Email address<input type="email" autoComplete="email" {...register('email')} placeholder="you@school.edu" /></label>{errors.email && <div className="field-error">{errors.email.message}</div>}<label>Password<input type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} {...register('password')} placeholder="At least 6 characters" /></label>{errors.password && <div className="field-error">{errors.password.message}</div>}{mode === 'signin' && <button type="button" className="forgot-link" onClick={requestReset} disabled={busy || resetSent}>{resetSent ? 'Reset link sent' : 'Forgot password?'}</button>}{error && <div className="form-alert" role="alert">{error}</div>}{notice && <div className="form-success" role="status">{notice}</div>}<button className="button button-primary submit-button" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}<ArrowRight size={17} /></button></form><div className="auth-foot"><ShieldCheck size={16} /><span>Protected by secure authentication and role-based access.</span></div></div><div className="auth-copyright">© {new Date().getFullYear()} Quorvia <span>·</span> Smarter Classes. Secure Assessments.</div></section></div>
}





