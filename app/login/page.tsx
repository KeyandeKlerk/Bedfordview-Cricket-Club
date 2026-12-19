'use client'
import { Suspense, useState, useId } from 'react'
import Link from 'next/link'
import AuthShell from '@/components/auth/AuthShell'
import { createBrowserDb } from '@/lib/supabase/browser'
import { safeNext } from '@/lib/auth/safe-next'
import { mfaPathAfterLogin, needsMfaAfterLogin } from '@/lib/auth/mfa'
import { toDbError, userMessage } from '@/lib/db/errors'
import { listMyRoles } from '@/lib/db/session'
import { useRouter, useSearchParams } from 'next/navigation'
import { useWords } from '@/components/layout/SessionProvider'

function LoginForm() {
  const w = useWords()
  const uid = useId()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(
    searchParams.get('error') === 'confirm_failed' ? 'That confirmation link is invalid or has expired. Please sign in, or request a new link.' : '',
  )

  async function handleLogin() {
    setError('')
    if (!email || !password) { setError('Please enter your email and password.'); return }
    setLoading(true)
    try {
      const db = createBrowserDb()
      const { error: authError } = await db.auth.signInWithPassword({ email, password })
      if (authError) throw authError
      const next = searchParams.get('next')
      const [{ data: aal }, roles] = await Promise.all([db.auth.mfa.getAuthenticatorAssuranceLevel(), listMyRoles(db)])
      if (aal && needsMfaAfterLogin(aal, roles)) {
        router.push(mfaPathAfterLogin(next ? safeNext(next, window.location.origin) : null))
        router.refresh()
        return
      }
      router.push(safeNext(next, window.location.origin))
      router.refresh()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      if (msg.toLowerCase().includes('email not confirmed')) {
        setError('Please confirm your email address before signing in.')
      } else if (msg.toLowerCase().includes('invalid login credentials')) {
        setError('Invalid email or password.')
      } else {
        setError(userMessage(toDbError(err).code))
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <>

      <AuthShell title="Sign in" sub={<>{w.noAccount} <Link href="/register">{w.joinLink}</Link></>}>

            {error && <div className="error-box">{error}</div>}

            <div className="auth-field">
              <label className="auth-label" htmlFor={`${uid}-1`}>Email address</label>
              <input id={`${uid}-1`}
                className="auth-input"
                type="email" autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleLogin()}
                placeholder="you@example.com"
              />
            </div>
            <div className="auth-field">
              <label className="auth-label" htmlFor={`${uid}-2`}>Password</label>
              <input id={`${uid}-2`}
                className="auth-input"
                type="password" autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleLogin()}
                placeholder="Your password"
              />
            </div>

            <div className="auth-sub" style={{ marginBottom: 12, marginTop: -6 }}>
              <Link href="/forgot-password">Forgot your password?</Link>
            </div>

            <button className="btn btn-primary btn-submit" onClick={handleLogin} disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
      </AuthShell>
    </>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  )
}
