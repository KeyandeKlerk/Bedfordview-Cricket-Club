'use client'
import { useState, useId } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthShell from '@/components/auth/AuthShell'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError, userMessage } from '@/lib/db/errors'

const MIN_PASSWORD = 10

export default function ResetPasswordPage() {
  const uid = useId()
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function handleSubmit() {
    setError('')
    if (password.length < MIN_PASSWORD) { setError(`Password must be at least ${MIN_PASSWORD} characters.`); return }
    if (password !== confirm) { setError('Passwords do not match.'); return }
    setLoading(true)
    try {
      const db = createBrowserDb()
      const { data: { user } } = await db.auth.getUser()
      if (!user) { setError('This reset link has expired. Please request a new one.'); return }
      const { error: err } = await db.auth.updateUser({ password })
      if (err) {
        if (err.message.toLowerCase().includes('password')) setError(err.message)
        else setError(userMessage(toDbError(err).code))
        return
      }
      setDone(true)
      router.refresh()
    } catch (err) {
      setError(userMessage(toDbError(err).code))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Choose a New Password">
      {done ? (
        <>
          <p className="auth-sub">Your password has been updated.</p>
          <Link href="/dashboard" className="btn btn-primary btn-submit" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            Continue to Dashboard
          </Link>
        </>
      ) : (
        <>
          {error && <div className="error-box">{error}</div>}
          <div className="auth-field">
            <label className="auth-label" htmlFor={`${uid}-1`}>New Password</label>
            <input id={`${uid}-1`} className="auth-input" type="password" value={password}
              onChange={e => setPassword(e.target.value)} placeholder={`Min ${MIN_PASSWORD} characters`} />
          </div>
          <div className="auth-field">
            <label className="auth-label" htmlFor={`${uid}-2`}>Confirm Password</label>
            <input id={`${uid}-2`} className="auth-input" type="password" value={confirm}
              onChange={e => setConfirm(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSubmit()} placeholder="Repeat password" />
          </div>
          <button className="btn btn-primary btn-submit" onClick={handleSubmit} disabled={loading}>
            {loading ? 'Saving…' : 'Update Password'}
          </button>
        </>
      )}
    </AuthShell>
  )
}
