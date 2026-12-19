'use client'
import { useRef, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { PROOF_TYPES, uploadPaymentProof, validateProofFile } from '@/lib/db/commerce'
import { toDbError } from '@/lib/db/errors'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { openProof } from './openProof'

/**
 * Proof-of-payment upload on an order page. Signed-in buyers pass `orderId` (and `proofPath` to view the file they
 * sent); a guest passes the order `token` from their link (a guest cannot view the file again, only replace it).
 * Shown while the order awaits payment, or when a proof is on file.
 */
export default function PaymentProofCard({ orderId, token = null, status, uploadedAt, proofPath = null }: {
  orderId: string; token?: string | null; status: string; uploadedAt: string | null; proofPath?: string | null
}) {
  const { readOnly } = useClubStatus()
  const input = useRef<HTMLInputElement>(null)
  const [at, setAt] = useState(uploadedAt)
  const [path, setPath] = useState(proofPath)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pending = status === 'pending_payment'
  if (!pending && !at) return null

  async function onFile(file: File | undefined) {
    if (!file) return
    const invalid = validateProofFile(file)
    if (invalid) { setError(invalid); return }
    setBusy(true); setError(null)
    try {
      const res = await uploadPaymentProof(createBrowserDb(), { orderId, token, file })
      setAt(res.uploadedAt)
      setPath(token ? null : res.path) // guests cannot read the file back (only the buyer's account and staff can)
    } catch (e) { setError(toDbError(e).message) }
    setBusy(false)
    if (input.current) input.current.value = ''
  }

  async function view() {
    if (!path) return
    const msg = await openProof(createBrowserDb(), path)
    if (msg) setError(msg)
  }

  return (
    <div className="order-card no-print" data-testid="proof-card">
      <div className="order-card-head"><div className="order-card-title">Proof of payment</div></div>
      <div style={{ padding: '14px 16px' }}>
        {at ? (
          <p data-testid="proof-status" style={{ fontSize: 13, color: 'rgb(var(--c-green-soft))', margin: '0 0 10px' }}>
            Proof received {new Date(at).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}.
            {pending ? ' We will confirm your payment.' : ''}
          </p>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 10px', lineHeight: 1.5 }}>
            Paid already? Upload your proof of payment (PDF, JPEG or PNG, up to 5 MB) so we can match it faster.
          </p>
        )}
        {pending && (
          <>
            <input
              ref={input} id="proof-file" type="file" accept={PROOF_TYPES.join(',')} data-testid="proof-input"
              onChange={(e) => onFile(e.target.files?.[0])} disabled={busy || readOnly} style={{ display: 'none' }}
            />
            <label
              htmlFor="proof-file" className="action-btn" role="button" tabIndex={0}
              aria-disabled={busy || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click() } }}
              style={busy || readOnly ? { opacity: 0.5, pointerEvents: 'none' } : undefined}
            >
              {busy ? 'Uploading…' : at ? 'Replace proof' : 'Upload proof of payment'}
            </label>
          </>
        )}
        {path && (
          <button type="button" className="action-btn" onClick={view} style={{ marginTop: 8, width: '100%' }}>View uploaded proof</button>
        )}
        {error && <p role="alert" data-testid="proof-error" style={{ color: 'rgb(var(--c-red-soft))', fontSize: 13, margin: '10px 0 0' }}>{error}</p>}
      </div>
    </div>
  )
}
