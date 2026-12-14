import { useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { openProof } from '@/components/shop/openProof'
import type { AdminOrder as Order } from '@/lib/db/commerce'

/** "Proof uploaded" badge for an order with a file on record. */
export function ProofBadge({ order }: { order: Pick<Order, 'proof_uploaded_at'> }) {
  if (!order.proof_uploaded_at) return null
  return <span className="badge badge-gold" data-testid="proof-badge" style={{ marginLeft: 4 }}>Proof uploaded</span>
}

/** Opens the proof file (signed URL, 5 minutes) in a new tab. */
export function ProofButton({ order, onError }: { order: Pick<Order, 'proof_path' | 'proof_uploaded_at'>; onError: (msg: string) => void }) {
  const [busy, setBusy] = useState(false)
  if (!order.proof_path) return null
  return (
    <button
      className="action-btn" disabled={busy} data-testid="proof-open"
      onClick={async () => {
        setBusy(true)
        const msg = await openProof(createBrowserDb(), order.proof_path!)
        if (msg) onError(msg)
        setBusy(false)
      }}
    >
      {busy ? '...' : 'Open proof'}
    </button>
  )
}
