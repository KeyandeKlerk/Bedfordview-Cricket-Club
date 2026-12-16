import { useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { markOrderPaid, PAYMENT_METHODS, type AdminOrder as Order, type PaymentMethod } from '@/lib/db/commerce'
import { centsToRandsText, formatPrice, parseRandsToCents } from '../_lib/orders'

/**
 * Inline "mark paid" form: what was received, when, how and under which bank reference. The amount starts at the
 * order total; when it differs a note is required (the server refuses otherwise: AMOUNT_MISMATCH).
 */
export function MarkPaidForm({ order, readOnly, variant, onCancel, onDone, onError }: {
  order: Order; readOnly: boolean; variant: 'row' | 'card'
  onCancel: () => void; onDone: (id: string) => void; onError: (msg: string) => void
}) {
  const [method, setMethod] = useState<PaymentMethod>('eft')
  const [amount, setAmount] = useState(centsToRandsText(order.amount_total_cents))
  const [paidOn, setPaidOn] = useState('')
  const [ref, setRef] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const cls = variant === 'row' ? 'action-btn' : 'ord-card-action-btn'
  const cents = parseRandsToCents(amount)
  const mismatch = cents !== null && cents !== order.amount_total_cents
  const blocked = cents === null || (mismatch && note.trim() === '')

  async function run() {
    if (cents === null) return
    setBusy(true)
    try {
      await markOrderPaid(createBrowserDb(), order.id, ref.trim(), {
        method, amountCents: cents, ...(paidOn ? { paidOn } : {}), ...(mismatch ? { overrideNote: note.trim() } : {}),
      })
      onDone(order.id)
    } catch (e) { onError(toDbError(e).message) }
    setBusy(false)
  }

  return (
    <div className="markpaid" role="group" aria-label={`Mark ${order.reference} paid`}>
      <label>Method
        <select className="date-input" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </label>
      <label>Amount received
        <input className="date-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
          aria-invalid={cents === null} />
      </label>
      <label>Date received
        <input className="date-input" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} title="Leave empty for today" />
      </label>
      <label>Bank reference
        <input className="date-input" placeholder="e.g. EFT ref" value={ref} onChange={(e) => setRef(e.target.value)} />
      </label>
      {mismatch && (
        <label className="markpaid-wide">
          Why does it differ from {formatPrice(order.amount_total_cents)}?
          <input className="date-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. part payment, bank fee" />
        </label>
      )}
      {cents === null && <div className="markpaid-wide markpaid-hint">Enter the amount in rands, e.g. 450.00.</div>}
      <div className="markpaid-wide" style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        <button className={`${cls} pay`} onClick={run} disabled={busy || readOnly || blocked} title={readOnly ? READ_ONLY_HINT : undefined}>
          {busy ? '...' : 'Confirm paid'}
        </button>
        <button className={cls} onClick={onCancel} disabled={busy}>Back</button>
      </div>
    </div>
  )
}
