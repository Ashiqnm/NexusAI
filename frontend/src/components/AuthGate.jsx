import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Eye, EyeOff, LoaderCircle, ShieldCheck } from 'lucide-react'
import Logo from './Logo'
import { supabase } from '../services/supabase'
import { verifyProfile } from '../services/api'
import './AuthGate.css'

function AuthPanel({ children }) {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-label="NexusAI access">
        <div className="auth-brand">
          <Logo size={44} />
          <span>Nexus<span className="accent-text">AI</span></span>
        </div>
        {children}
      </section>
    </main>
  )
}

function Login({ notice }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (signInError || !data.session) {
        setError(signInError?.status === 429
          ? 'Too many attempts. Wait a moment before trying again.'
          : 'Unable to sign in. Check your email and password and try again.')
      }
    } catch {
      setError('Unable to connect to the login service. Try again shortly.')
    } finally {
      setPassword('')
      setShowPassword(false)
      setBusy(false)
      inFlight.current = false
    }
  }

  return (
    <AuthPanel>
      <h1>Sign in to your workspace</h1>
      <p className="auth-description">Use your authorized NexusAI account.</p>
      {notice && <div className="auth-notice" role="status">{notice}</div>}
      <form className="auth-form" onSubmit={handleSubmit}>
        <label htmlFor="login-email">Email address</label>
        <input id="login-email" name="email" type="email" autoComplete="username"
          value={email} onChange={(event) => setEmail(event.target.value)}
          placeholder="you@company.com" required disabled={busy} />
        <label htmlFor="login-password">Password</label>
        <div className="auth-password">
          <input id="login-password" name="password"
            type={showPassword ? 'text' : 'password'} autoComplete="current-password"
            value={password} onChange={(event) => setPassword(event.target.value)}
            required disabled={busy} />
          <button type="button" className="auth-password-toggle"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            disabled={busy}>
            {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </div>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="btn btn--primary auth-submit" type="submit" disabled={busy}>
          {busy ? <><LoaderCircle size={18} className="spin" /> Signing in</>
            : <>Sign in <ArrowRight size={18} /></>}
        </button>
      </form>
      <div className="auth-footer"><ShieldCheck size={17} /> Access is restricted to authorized users.</div>
    </AuthPanel>
  )
}

/**
 * AuthGate only displays the workspace after FastAPI verifies the session.
 * The browser never makes its own authorization decision from an unverified
 * Supabase user object. Each protected API request is also checked server-side.
 */
export default function AuthGate({ children }) {
  const [session, setSession] = useState(undefined)
  const [verification, setVerification] = useState(null)
  const [retry, setRetry] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const [notice, setNotice] = useState('')
  const owner = session?.user?.id
  const token = session?.access_token

  useEffect(() => {
    if (!supabase) return
    // Keep this callback synchronous to avoid SDK auth-lock deadlocks.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next) setVerification(null)
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!owner || !token) return
    const controller = new AbortController()
    // Keep an already verified workspace open during token refresh for the
    // same user. A different user or failed verification cannot enter it.
    setVerification((previous) => previous?.profile?.userId === owner ? previous : null)
    verifyProfile(token, { signal: controller.signal }).then((profile) => {
      if (controller.signal.aborted) return
      if (profile.userId !== owner) {
        setVerification({ owner, error: 'This session could not be verified.' })
        return
      }
      setVerification({ owner, profile })
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setVerification({ owner, error: error.userMessage || 'Unable to verify your access.' })
      }
    })
    return () => controller.abort()
  }, [owner, token, retry])

  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    setNotice('')
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) setNotice('Local sign-out completed, but server revocation could not be confirmed.')
    } catch {
      setNotice('Local sign-out could not be confirmed. Close this tab if needed.')
    } finally {
      // Check the SDK's local session without displaying token values.
      try {
        const { data } = await supabase.auth.getSession()
        setSession(data.session ?? null)
        if (data.session) {
          setVerification({ owner: data.session.user.id, error: 'Sign-out did not complete. Try signing out again.' })
        } else {
          setVerification(null)
        }
      } catch {
        setSession(null)
        setVerification(null)
      }
      setSigningOut(false)
    }
  }

  if (!supabase) {
    return <AuthPanel><h1>Setup required</h1><p className="auth-description">
      Check the Supabase URL and publishable key in frontend/.env.local, then restart Vite.
    </p></AuthPanel>
  }

  if (session === undefined || signingOut) {
    return <AuthPanel><div className="auth-progress" role="status">
      <LoaderCircle className="spin" size={22} /> {signingOut ? 'Signing out' : 'Loading your session'}
    </div></AuthPanel>
  }

  if (!session) return <Login notice={notice} />

  if (!verification || verification.owner !== owner) {
    return <AuthPanel><div className="auth-progress" role="status">
      <LoaderCircle className="spin" size={22} /> Verifying your access
    </div></AuthPanel>
  }

  if (verification.error) {
    return <AuthPanel>
      <h1>Access unavailable</h1>
      <div className="auth-error" role="alert">{verification.error}</div>
      <div className="auth-actions">
        <button className="btn btn--primary" onClick={() => {
          setVerification(null)
          setRetry((value) => value + 1)
        }}>Check access again</button>
        <button className="btn btn--ghost" onClick={signOut}>Sign out</button>
      </div>
    </AuthPanel>
  }

  return children({
    profile: verification.profile,
    signOut,
    // A rejected API token closes the workspace without resending the chat.
    onAuthFailure: () => {
      setVerification({ owner, error: 'Your access was rejected. Sign out and sign in again, or check access.' })
    },
  })
}
