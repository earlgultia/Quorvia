import { useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowRight, BookOpen, ClipboardCheck, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { applyPointerTilt, resetPointerTilt } from '../lib/pointerTilt'

type Props = { error: string; onError: (message: string) => void; initialMode?: 'signin' | 'signup'; sessionNotice?: string; onClearSessionNotice?: () => void }
const schema = z.object({ email: z.email('Enter a valid email address.'), password: z.string().min(6, 'Password must be at least 6 characters.'), confirmPassword: z.string().optional(), studentNumber: z.string().optional(), firstName: z.string().optional(), middleName: z.string().optional(), lastName: z.string().optional() })
type FormValues = z.infer<typeof schema>

export function AuthScreen({ error, onError, initialMode = 'signin', sessionNotice = '', onClearSessionNotice }: Props) {
  const navigate = useNavigate()
  const isInstalledApp = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode)
  useEffect(() => setMode(initialMode), [initialMode])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [resetSentForEmail, setResetSentForEmail] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const tiltStory = (event: ReactPointerEvent<HTMLElement>) => applyPointerTilt(event.currentTarget, event.nativeEvent, 3)
  const tiltAuthCard = (event: ReactPointerEvent<HTMLElement>) => applyPointerTilt(event.currentTarget, event.nativeEvent, 2.1)
  const resetTilt = (event: ReactPointerEvent<HTMLElement>) => resetPointerTilt(event.currentTarget)
  const { register, handleSubmit, watch, setError, formState: { errors } } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '', confirmPassword: '', studentNumber: '', firstName: '', middleName: '', lastName: '' } })
  const emailValue = watch('email')
  const signInWithGoogle = async () => {
    if (!supabase) return
    setBusy(true); onError(''); setNotice(''); onClearSessionNotice?.()
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/` },
      })
      if (oauthError) throw oauthError
    } catch (oauthFailure) {
      const message = oauthFailure instanceof Error ? oauthFailure.message : String(oauthFailure)
      if (message.toLowerCase().includes('provider is not enabled')) {
        onError('Google sign-in is not enabled for Quorvia yet. The project owner must enable Google in Supabase Authentication → Providers and add the Google OAuth client ID and secret.')
      } else {
        onError(message || 'Could not connect to Google. Please try again.')
      }
      setBusy(false)
    }
  }
  const submit = handleSubmit(async values => {
    if (!supabase) return
    if (mode === 'signup') {
      if (!values.confirmPassword) { setError('confirmPassword', { message: 'Confirm your password.' }); return }
      if (values.password !== values.confirmPassword) { setError('confirmPassword', { message: 'Passwords do not match.' }); return }
      if (!values.studentNumber?.trim()) { setError('studentNumber', { message: 'Enter the Student ID shown on your school ID.' }); return }
      if (!values.firstName?.trim()) { setError('firstName', { message: 'Enter your first name.' }); return }
      if (!values.lastName?.trim()) { setError('lastName', { message: 'Enter your last name.' }); return }
    }
    setBusy(true); onError(''); setNotice(''); onClearSessionNotice?.()
    try {
      if (mode === 'signin') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: values.email, password: values.password })
        if (authError) throw authError
      } else {
        const { data, error: authError } = await supabase.auth.signUp({ email: values.email, password: values.password, options: { data: { student_number: values.studentNumber?.trim().toUpperCase(), first_name: values.firstName?.trim(), middle_name: values.middleName?.trim() || '', last_name: values.lastName?.trim() } } })
        if (authError) throw authError
        if (!data.session) setNotice('Check your email to confirm your account, then sign in here.')
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Authentication failed. Please try again.'
      const normalizedMessage = message.toLowerCase()
      if (mode === 'signup' && normalizedMessage.includes('student_number')) {
        onError('That Student ID is already linked to an account. Check the ID or ask your teacher to contact the Super Admin.')
      } else if (mode === 'signup' && normalizedMessage.includes('already registered')) {
        onError('An account already uses this email. Sign in or use Forgot password to recover it.')
      } else {
        onError(message)
      }
    }
    finally { setBusy(false) }
  })
  const requestReset = async () => {
    const email = emailValue.trim()
    if (!email || !z.email().safeParse(email).success) { onError('Enter a valid email address first.'); return }
    if (!supabase) { onError('Password recovery is unavailable right now. Refresh the page and try again.'); return }
    onError(''); setNotice(''); setBusy(true)
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
      if (resetError) throw resetError
      setResetSentForEmail(email)
      setNotice('If an account exists for that address, a password reset link is on its way.')
    } catch (failure) {
      onError(failure instanceof Error ? failure.message : 'Could not send the reset link. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }
  const resetAlreadySent = resetSentForEmail === emailValue.trim()
  return <div className={`auth-layout ${mode === 'signin' ? 'auth-signin-layout' : 'auth-signup-layout'}`}><section className="auth-story auth-depth-card" onPointerMove={tiltStory} onPointerLeave={resetTilt}><div className="brand brand-light"><div className="brand-icon"><img className="quorvia-app-icon" src="/icon.svg" alt="" /></div><div><strong>quorvia</strong><span>SMART LEARNING</span></div><Link to="/" className="auth-home-link">Back to home</Link></div><div className="story-copy"><div className="eyebrow"><span /> SMART LEARNING, ASSESSMENT & EXAMS</div><h1>{mode === 'signin' ? <>Smarter learning.<br /><em>Better teaching.</em></> : <>Start your<br /><em>learning journey.</em></>}</h1><p>Join your classes, keep up with coursework, and take assessments in one secure learning space.</p><div className="auth-highlights"><span><ShieldCheck size={14} /> Secure class access</span><span><BookOpen size={14} /> Learning materials</span><span><ClipboardCheck size={14} /> Quizzes and exams</span></div></div><div className="story-footer"><span>01</span> LEARNING, MADE CLEARER <span className="footer-line" /></div></section>{mode === 'signin' && <Link to="/" className="auth-mobile-brand"><span className="landing-logo"><img className="quorvia-app-icon" src="/icon.svg" alt="" /></span><span><strong>quorvia</strong><small>SMART LEARNING</small></span></Link>}<section className="auth-panel auth-depth-card auth-form-depth" onPointerMove={tiltAuthCard} onPointerLeave={resetTilt}><div className="auth-panel-inner"><Link to="/" className="auth-mobile-brand"><span className="landing-logo"><img className="quorvia-app-icon" src="/icon.svg" alt="" /></span><span><strong>quorvia</strong><small>SMART LEARNING</small></span></Link>{mode === 'signin' && !isInstalledApp && <Link to="/" className="auth-mobile-back">← Back to home</Link>}<div className="auth-overline">WELCOME TO QUORVIA</div><h2>{mode === 'signin' ? 'Welcome back!' : 'Create your account'}</h2><p className="auth-subtitle">{mode === 'signin' ? 'Sign in to continue to your learning workspace.' : 'Create a student account using the name and Student ID shown on your school records.'}</p><div className="auth-tabs"><button className={mode === 'signin' ? 'selected' : ''} onClick={() => { navigate('/login'); setMode('signin'); onError(''); setNotice('') }}>Sign in</button><button className={mode === 'signup' ? 'selected' : ''} onClick={() => { navigate('/signup'); setMode('signup'); onError(''); setNotice('') }}>Create account</button></div><form onSubmit={submit} className="auth-form">{mode === 'signup' && <div className="signup-fields"><label className="student-id-field">Student ID<input required maxLength={50} autoComplete="off" {...register('studentNumber')} /><small>As on your school ID. Your teacher uses it to find you in class records.</small>{errors.studentNumber && <span className="field-error">{errors.studentNumber.message}</span>}</label><label>First name<input required autoComplete="given-name" {...register('firstName')} />{errors.firstName && <span className="field-error">{errors.firstName.message}</span>}</label><label>Last name<input required autoComplete="family-name" {...register('lastName')} />{errors.lastName && <span className="field-error">{errors.lastName.message}</span>}</label><label>Middle name <span className="optional-label">OPTIONAL</span><input autoComplete="additional-name" {...register('middleName')} /></label></div>}<label>Email address<input type="email" autoComplete="email" {...register('email')} /></label>{errors.email && <div className="field-error">{errors.email.message}</div>}<label>Password<div className="auth-password-field"><input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} {...register('password')} /><button type="button" className="password-visibility" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>{errors.password && <div className="field-error">{errors.password.message}</div>}{mode === 'signup' && <label>Confirm password<div className="auth-password-field"><input type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" {...register('confirmPassword')} /><button type="button" className="password-visibility" aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'} onClick={() => setShowConfirmPassword(value => !value)}>{showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>{errors.confirmPassword && <span className="field-error">{errors.confirmPassword.message}</span>}</label>}{mode === 'signin' && <button type="button" className="forgot-link" onClick={requestReset} disabled={busy || resetAlreadySent}>{resetAlreadySent ? 'Reset link sent' : 'Forgot password?'}</button>}{sessionNotice && <div className="form-success" role="status">{sessionNotice}</div>}{error && <div className="form-alert" role="alert">{error}</div>}{notice && (!resetSentForEmail || resetSentForEmail === emailValue.trim()) && <div className="form-success" role="status">{notice}</div>}<button className="button button-primary submit-button" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Log in' : 'Create account'}<ArrowRight size={17} /></button></form>{mode === 'signin' && <><div className="auth-divider"><span>or</span></div><button type="button" className="auth-google-button" disabled={busy} onClick={() => void signInWithGoogle()}><GoogleMark />{busy ? 'Connecting to Google…' : 'Continue with Google'}</button></>}<p className="auth-legal-copy">By signing in, you agree to our <Link to="/terms"><strong>Terms and Conditions</strong></Link> and <Link to="/privacy"><strong>Data Privacy Policy</strong></Link>.</p><Link className="auth-switch-link" to={mode === 'signin' ? '/signup' : '/login'}>{mode === 'signin' ? 'New student? Create an account' : 'Already have an account? Sign in'}</Link></div><div className="auth-copyright">© {new Date().getFullYear()} Quorvia <span>·</span> Smarter Classes. Secure Assessments.</div></section></div>
}

function GoogleMark() {
  return <svg className="google-mark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" transform="translate(0 5)"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.89c-.58 2.96-2.26 5.48-4.73 7.18l7.65 5.94c4.46-4.12 7.17-10.2 7.17-17.59Z"/><path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19Z" transform="translate(0 5)"/><path fill="#34A853" d="M24 48c6.48 0 11.94-2.13 15.91-5.81l-7.65-5.94c-2.13 1.43-4.85 2.28-8.26 2.28-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>
}





