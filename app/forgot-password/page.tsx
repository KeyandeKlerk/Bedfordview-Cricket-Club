'use client'
import { useState, useId } from 'react'
import Link from 'next/link'
import AuthShell from '@/components/auth/AuthShell'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError, userMessage } from '@/lib/db/errors'

export default function ForgotPasswordPage() {
  const uid = useId()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function handleSubmit() {
    setError('')
    if (!email.trim()) { setError('Please enter your email address.'); return }
    setLoading(true)
    try {
      const { error: err } = await createBrowserDb().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
      })
      if (err) throw err
      // Same response whether or not the address exists (no account enumeration).
      setSent(true)
    } catch (err) {
      setError(userMessage(toDbError(err).code))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      sub={<>Remembered it? <Link href="/login">Sign in</Link></>}
    >
      {sent ? (
        <p className="auth-sub" style={{ marginBottom: 0 }}>
          If an account exists for <strong>{email}</strong>, we&apos;ve sent a link to reset your password. Check your inbox.
        </p>
      ) : (
        <>
          {error && <div className="error-box">{error}</div>}
          <div className="auth-field">
            <label className="auth-label" htmlFor={`${uid}-1`}>Email address</label>
            <input id={`${uid}-1`}
              className="auth-input"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSubmit()}
              placeholder="you@example.com"
            />
          </div>
          <button className="btn btn-primary btn-submit" onClick={handleSubmit} disabled={loading}>
            {loading ? 'Sending…' : 'Send reset link'}
          </button>
        </>
      )}
    </AuthShell>
  )
}
