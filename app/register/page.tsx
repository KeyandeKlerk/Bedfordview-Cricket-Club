'use client'
import { useState, useId } from 'react'
import Link from 'next/link'
import AuthShell from '@/components/auth/AuthShell'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError, userMessage } from '@/lib/db/errors'
import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy'
import { useWords } from '@/components/layout/SessionProvider'

const MIN_PASSWORD = 10

export default function RegisterPage() {
  const w = useWords()
  const uid = useId()
  const [form, setForm] = useState({ full_name: '', email: '', password: '', confirm_password: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [acceptPrivacy, setAcceptPrivacy] = useState(false)

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  async function handleSubmit() {
    setError('')
    if (!form.full_name || !form.email || !form.password) { setError('Please fill in all required fields.'); return }
    if (form.password !== form.confirm_password) { setError('Passwords do not match.'); return }
    if (form.password.length < MIN_PASSWORD) { setError(`Password must be at least ${MIN_PASSWORD} characters.`); return }
    if (!acceptPrivacy) { setError('Please confirm you have read the privacy notice.'); return }

    setLoading(true)
    try {
      const { error: signUpError } = await createBrowserDb().auth.signUp({
        email: form.email.trim(),
        password: form.password,
        options: {
          data: { full_name: form.full_name.trim(), privacy_notice_version: PRIVACY_NOTICE_VERSION },
          emailRedirectTo: `${window.location.origin}/auth/confirm?next=/dashboard`,
        },
      })
      if (signUpError) {
        const msg = signUpError.message.toLowerCase()
        if (msg.includes('password')) setError(signUpError.message)
        else setError(userMessage(toDbError(signUpError).code))
        return
      }
      // Email confirmation is on: no session until the link is clicked.
      setSuccess(true)
    } catch (err) {
      setError(userMessage(toDbError(err).code))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <style>{`
        .field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        @media (max-width: 420px) { .field-row { grid-template-columns: 1fr; } }
        .checkbox-row { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; cursor: pointer; min-height: 44px; }
        .checkbox-row input { width: 20px; height: 20px; accent-color: var(--accent); }
        .checkbox-row, .checkbox-row span { font: 15px var(--font-body), sans-serif; text-transform: none; letter-spacing: 0; color: var(--text); }
        .checkbox-row a { color: var(--link); }
        .success-card { text-align: center; }
        .success-title { font: 800 22px var(--font-display), sans-serif; color: var(--text); margin-bottom: 10px; }
        .success-sub { color: var(--muted); font-size: 15px; line-height: 1.6; margin-bottom: 20px; }
`}</style>

      <AuthShell title={success ? 'Check your email' : w.join} sub={success ? undefined : <>{w.haveAccount} <Link href="/login">Sign in</Link></>}>
            {success ? (
              <div className="success-card">
                <p className="success-sub">
                  We sent a confirmation link to <strong>{form.email}</strong>. Click it to activate your account.
                  Once confirmed, you can create your {w.person} profile or register your child from your dashboard.
                </p>
                <Link href="/login" className="btn btn-primary" style={{ display: 'inline-flex' }}>
                  Sign in
                </Link>
              </div>
            ) : (
              <>
                {error && <div className="error-box">{error}</div>}

                <div className="auth-field">
                  <label className="auth-label" htmlFor={`${uid}-1`}>Full name</label>
                  <input id={`${uid}-1`} className="auth-input" value={form.full_name}
                    onChange={e => set('full_name', e.target.value)}
                    placeholder="Your full name" />
                </div>
                <div className="auth-field">
                  <label className="auth-label" htmlFor={`${uid}-2`}>Email address</label>
                  <input id={`${uid}-2`} className="auth-input" type="email" value={form.email}
                    onChange={e => set('email', e.target.value)}
                    placeholder="you@example.com" />
                </div>
                <div className="field-row">
                  <div className="auth-field">
                    <label className="auth-label" htmlFor={`${uid}-3`}>Password</label>
                    <input id={`${uid}-3`} className="auth-input" type="password" value={form.password}
                      onChange={e => set('password', e.target.value)}
                      placeholder={`Min ${MIN_PASSWORD} characters`} />
                  </div>
                  <div className="auth-field">
                    <label className="auth-label" htmlFor={`${uid}-4`}>Confirm password</label>
                    <input id={`${uid}-4`} className="auth-input" type="password" value={form.confirm_password}
                      onChange={e => set('confirm_password', e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                      placeholder="Repeat password" />
                  </div>
                </div>

                <label className="checkbox-row">
                  <input type="checkbox" checked={acceptPrivacy} onChange={e => setAcceptPrivacy(e.target.checked)} />
                  <span>I have read the <Link href="/club/privacy" target="_blank">privacy notice</Link>.</span>
                </label>

                <button className="btn btn-primary btn-submit" onClick={handleSubmit} disabled={loading}>
                  {loading ? 'Creating account…' : 'Create account'}
                </button>
              </>
            )}
      </AuthShell>
    </>
  )
}
