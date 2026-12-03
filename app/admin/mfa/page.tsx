'use client'
import { Suspense, useCallback, useEffect, useRef, useState, useId } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import AuthShell from '@/components/auth/AuthShell'
import { createBrowserDb } from '@/lib/supabase/browser'
import { toDbError, userMessage } from '@/lib/db/errors'
import { enrolFriendlyName, mfaStep, staleTotpFactors, type MfaStep } from '@/lib/auth/mfa'
import { safeNext } from '@/lib/auth/safe-next'

type Enrolment = { factorId: string; qr: string; secret: string }

function MfaForm() {
  const uid = useId()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [step, setStep] = useState<MfaStep | 'loading'>('loading')
  const [factorId, setFactorId] = useState('')
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const started = useRef(false)

  const finish = useCallback(() => {
    const target = safeNext(searchParams.get('next'), window.location.origin)
    // /dashboard is safeNext's default; admins land on /admin unless a next was given.
    router.replace(searchParams.get('next') ? target : '/admin')
    router.refresh()
  }, [router, searchParams])

  useEffect(() => {
    // Strict-mode double mount must not run two enrol/cleanup sequences.
    if (started.current) return
    started.current = true
    async function init() {
      const db = createBrowserDb()
      try {
        const { data: { user } } = await db.auth.getUser()
        if (!user) { router.replace('/login?next=/admin/mfa'); return }
        const [{ data: aal, error: aalErr }, { data: factors, error: facErr }] = await Promise.all([
          db.auth.mfa.getAuthenticatorAssuranceLevel(),
          db.auth.mfa.listFactors(),
        ])
        if (aalErr) throw aalErr
        if (facErr) throw facErr
        const totp = factors?.totp ?? []
        const next = mfaStep({ currentLevel: aal?.currentLevel ?? null }, totp)
        if (next === 'done') { finish(); return }
        if (next === 'verify') {
          setFactorId(totp.find((f) => f.status === 'verified')!.id)
        } else {
          // A factor's QR/secret is only returned at enrol time, so an unverified factor can't be re-shown;
          // only abandoned (stale) ones are removed, never one that may still be mid-scan.
          for (const f of staleTotpFactors(factors?.all ?? [])) await db.auth.mfa.unenroll({ factorId: f.id })
          const { data, error: enrolErr } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: enrolFriendlyName() })
          if (enrolErr) throw enrolErr
          setEnrolment({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
          setFactorId(data.id)
        }
        setStep(next)
      } catch (err) {
        setError(userMessage(toDbError(err).code)); setStep('verify')
      }
    }
    init()
  }, [router, finish])

  async function handleVerify() {
    setError('')
    if (!/^\d{6}$/.test(code)) { setError('Enter the 6-digit code from your authenticator app.'); return }
    setBusy(true)
    try {
      const { error: err } = await createBrowserDb().auth.mfa.challengeAndVerify({ factorId, code })
      if (err) { setError('That code was not accepted. Please try again.'); return }
      finish()
    } catch (err) {
      setError(userMessage(toDbError(err).code))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title={step === 'enrol' ? 'Set Up Two-Factor Authentication' : 'Two-Factor Authentication'}
      sub={step === 'enrol'
        ? 'Scan the QR code with an authenticator app, then enter the 6-digit code.'
        : 'Enter the 6-digit code from your authenticator app to continue.'}
    >
      {error && <div className="error-box">{error}</div>}
      {step === 'loading' ? (
        <p className="auth-sub">Loading…</p>
      ) : (
        <>
          {step === 'enrol' && enrolment && (
            <div style={{ textAlign: 'center', marginBottom: 18 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={enrolment.qr} alt="TOTP QR code" width={180} height={180} style={{ background: '#fff', borderRadius: 8, padding: 8 }} />
              <div className="auth-sub" style={{ marginTop: 10, marginBottom: 0, wordBreak: 'break-all' }}>
                Or enter this key manually: <strong>{enrolment.secret}</strong>
              </div>
            </div>
          )}
          <div className="auth-field">
            <label className="auth-label" htmlFor={`${uid}-1`}>Authentication Code</label>
            <input id={`${uid}-1`}
              className="auth-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
              onKeyDown={e => e.key === 'Enter' && handleVerify()}
              placeholder="123456"
            />
          </div>
          <button className="btn btn-primary btn-submit" onClick={handleVerify} disabled={busy || !factorId}>
            {busy ? 'Verifying…' : step === 'enrol' ? 'Enable & Continue' : 'Verify'}
          </button>
        </>
      )}
    </AuthShell>
  )
}

export default function AdminMfaPage() {
  return (
    <Suspense fallback={null}>
      <MfaForm />
    </Suspense>
  )
}
