'use client'
import { useState, useId } from 'react'
import Link from 'next/link'
import { AuthLogo } from '@/components/auth/AuthShell'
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
        .auth-page {
          min-height: 100vh;
          padding-top: var(--nav-h);
          display: flex;
          align-items: center;
          justify-content: center;
          padding-bottom: 60px;
          position: relative;
        }
        .auth-page::before {
          content: '';
          position: fixed;
          top: 50%; left: 50%;
          transform: translate(-50%, -50%);
          width: 600px; height: 500px;
          background: radial-gradient(circle, rgba(37,99,235,0.1) 0%, transparent 65%);
          pointer-events: none;
        }

        .auth-wrap {
          width: 100%;
          max-width: 540px;
          padding: 24px;
          position: relative; z-index: 1;
        }

        .auth-logo {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          margin-bottom: 32px;
          text-decoration: none;
        }
        .auth-logo-icon {
          width: 40px; height: 40px;
          background: linear-gradient(135deg, #1d4ed8, #0ea5e9);
          border-radius: 10px;
          display: flex; align-items: center; justify-content: center;
          font-family: 'Syne', sans-serif;
          font-size: 13px; font-weight: 800;
          color: #fff;
          box-shadow: 0 4px 16px rgba(29,78,216,0.4);
        }
        .auth-logo-text {
          font-family: 'Syne', sans-serif;
          font-size: 15px; font-weight: 800;
          color: rgb(var(--c-ink));
          letter-spacing: -0.01em;
        }

        .auth-card {
          background: rgb(var(--c-card) / 0.85);
          border: 1px solid rgb(var(--c-blue-mid) / 0.18);
          border-radius: 16px;
          padding: 36px;
          backdrop-filter: blur(20px);
          position: relative;
          overflow: hidden;
        }
        .auth-card::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.5), transparent);
        }
        @media (max-width: 500px) { .auth-card { padding: 24px; } }

        .auth-title {
          font-family: 'Syne', sans-serif;
          font-size: 26px;
          font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.02em;
          margin-bottom: 6px;
        }
        .auth-sub {
          font-family: 'Outfit', sans-serif;
          color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
          font-size: 13px;
          margin-bottom: 28px;
        }
        .auth-sub a {
          color: rgb(var(--c-blue-bright));
          text-decoration: none;
          font-weight: 600;
          transition: color 0.15s;
        }
        .auth-sub a:hover { color: rgb(var(--c-ink-soft)); }

        .error-box {
          background: rgb(var(--c-red) / 0.1);
          border: 1px solid rgb(var(--c-red) / 0.25);
          color: rgb(var(--c-red-soft));
          padding: 12px 16px;
          border-radius: 8px;
          font-family: 'Outfit', sans-serif;
          font-size: 13px;
          margin-bottom: 20px;
          display: flex; align-items: center; gap: 8px;
        }
        .error-box::before { content: '⚠'; font-size: 14px; }

        .success-card {
          text-align: center;
          padding: 8px 0;
        }
        .success-icon {
          width: 56px; height: 56px; border-radius: 14px;
          background: linear-gradient(135deg, #1d4ed8, #0ea5e9);
          display: flex; align-items: center; justify-content: center;
          font-size: 24px;
          margin: 0 auto 20px;
          box-shadow: 0 4px 20px rgba(29,78,216,0.4);
        }
        .success-title {
          font-family: 'Syne', sans-serif;
          font-size: 22px; font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.01em;
          margin-bottom: 10px;
        }
        .success-sub {
          font-family: 'Outfit', sans-serif;
          font-size: 13px;
          color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
          line-height: 1.6;
          margin-bottom: 24px;
        }

        .auth-field { margin-bottom: 18px; }
        .auth-label {
          display: block;
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          margin-bottom: 8px;
        }
        .auth-input, .auth-select {
          width: 100%;
          background: rgb(var(--c-surface) / 0.8);
          border: 1px solid rgb(var(--c-blue-mid) / 0.18);
          border-radius: 8px;
          color: rgb(var(--c-ink));
          font-family: 'Outfit', sans-serif;
          font-size: 14px;
          padding: 12px 16px;
          outline: none;
          transition: border-color 0.15s, box-shadow 0.15s;
        }
        .auth-input:focus, .auth-select:focus {
          border-color: rgb(var(--c-blue-bright) / 0.5);
          box-shadow: 0 0 0 3px rgba(37,99,235,0.12);
        }
        .auth-input::placeholder { color: rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k))); }
        .auth-select option { background: rgb(var(--c-surface)); }

        .field-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
        }
        @media (max-width: 500px) { .field-row { grid-template-columns: 1fr; } }

        .section-divider {
          display: flex;
          align-items: center;
          gap: 12px;
          margin: 24px 0 20px;
        }
        .section-divider-line {
          flex: 1; height: 1px;
          background: rgb(var(--c-blue-mid) / 0.12);
        }
        .section-divider-text {
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.2em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          white-space: nowrap;
        }

        .btn-submit {
          width: 100%;
          height: 48px;
          margin-top: 8px;
          font-size: 14px;
        }

        .choose-cards {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .choose-card {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 18px 20px;
          border-radius: 12px;
          border: 1px solid rgb(var(--c-blue-mid) / 0.18);
          background: rgb(var(--c-veil) / 0.02);
          cursor: pointer;
          transition: border-color 0.15s, background 0.15s;
          text-align: left;
        }
        .choose-card:hover {
          border-color: rgb(var(--c-blue-bright) / 0.5);
          background: rgba(37,99,235,0.07);
        }
        .choose-card-icon { font-size: 26px; flex-shrink: 0; }
        .choose-card-label {
          font-family: 'Syne', sans-serif;
          font-size: 15px; font-weight: 800; color: rgb(var(--c-ink-strong));
          margin-bottom: 2px;
        }
        .choose-card-sub {
          font-family: 'Outfit', sans-serif;
          font-size: 12px; color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
        }

        .back-link {
          background: none; border: none; cursor: pointer;
          color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k))); font-family: 'Outfit', sans-serif;
          font-size: 12px; padding: 0; margin-bottom: 16px;
          display: inline-flex; align-items: center; gap: 6px;
        }
        .back-link:hover { color: rgb(var(--c-ink-soft)); }

        .checkbox-row {
          display: flex; align-items: center; gap: 10px;
          margin-bottom: 18px; cursor: pointer;
        }
        .checkbox-row input { width: 16px; height: 16px; accent-color: #2563eb; }
        .checkbox-row span {
          font-family: 'Outfit', sans-serif; font-size: 13px; color: rgb(var(--c-ink) / 0.85);
        }
      `}</style>

      <div className="auth-page">
        <div className="auth-wrap">
          <AuthLogo />

          <div className="auth-card">
            {success ? (
              <div className="success-card">
                <div className="success-icon">🏏</div>
                <div className="success-title">Check your email</div>
                <p className="success-sub">
                  We sent a confirmation link to <strong>{form.email}</strong>. Click it to activate your account.
                  Once confirmed, you can create your {w.person} profile or register your child from your dashboard.
                </p>
                <Link href="/login" className="btn btn-primary" style={{ display: 'inline-flex' }}>
                  Sign In
                </Link>
              </div>
            ) : (
              <>
                <div className="auth-title">{w.join}</div>
                <div className="auth-sub">
                  {w.haveAccount} <Link href="/login">Sign in →</Link>
                </div>

                {error && <div className="error-box">{error}</div>}

                <div className="auth-field">
                  <label className="auth-label" htmlFor={`${uid}-1`}>Full Name *</label>
                  <input id={`${uid}-1`} className="auth-input" value={form.full_name}
                    onChange={e => set('full_name', e.target.value)}
                    placeholder="Your full name" />
                </div>
                <div className="auth-field">
                  <label className="auth-label" htmlFor={`${uid}-2`}>Email Address *</label>
                  <input id={`${uid}-2`} className="auth-input" type="email" value={form.email}
                    onChange={e => set('email', e.target.value)}
                    placeholder="you@example.com" />
                </div>
                <div className="field-row">
                  <div className="auth-field">
                    <label className="auth-label" htmlFor={`${uid}-3`}>Password *</label>
                    <input id={`${uid}-3`} className="auth-input" type="password" value={form.password}
                      onChange={e => set('password', e.target.value)}
                      placeholder={`Min ${MIN_PASSWORD} characters`} />
                  </div>
                  <div className="auth-field">
                    <label className="auth-label" htmlFor={`${uid}-4`}>Confirm *</label>
                    <input id={`${uid}-4`} className="auth-input" type="password" value={form.confirm_password}
                      onChange={e => set('confirm_password', e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                      placeholder="Repeat password" />
                  </div>
                </div>

                <label className="checkbox-row">
                  <input type="checkbox" checked={acceptPrivacy} onChange={e => setAcceptPrivacy(e.target.checked)} />
                  <span>I have read the <Link href="/privacy" target="_blank" style={{ color: 'rgb(var(--c-blue-bright))' }}>privacy notice</Link>.</span>
                </label>

                <button className="btn btn-primary btn-submit" onClick={handleSubmit} disabled={loading}>
                  {loading ? 'Creating Account…' : 'Create Account'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
