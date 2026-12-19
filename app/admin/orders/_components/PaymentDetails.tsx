import type { AdminOrder as Order } from '@/lib/db/commerce'
import { METHOD_LABEL, formatDate, formatPrice } from '../_lib/orders'
import { ProofButton } from './ProofView'

/** Expanded-order block: the recorded payment (paid orders) and the proof file (any order that has one). */
export function PaymentDetails({ order, onError }: { order: Order; onError: (msg: string) => void }) {
  const paid = order.paid_at !== null && order.payment_amount_cents !== null
  if (!paid && !order.proof_path) return null
  return (
    <div style={{ marginTop: 10 }} data-testid="payment-details">
      <div className="expand-title">Payment</div>
      {paid && (
        <div style={{ fontSize: 12, color: 'rgb(var(--c-green-soft))', lineHeight: 1.7 }}>
          {formatPrice(order.payment_amount_cents!)} {order.payment_method ? `by ${METHOD_LABEL[order.payment_method] ?? order.payment_method}` : ''}
          {order.payment_date ? ` on ${formatDate(order.payment_date)}` : ''}
          {order.payment_ref ? ` · ref ${order.payment_ref}` : ''}
          {order.payment_amount_cents !== order.amount_total_cents && (
            <div style={{ color: 'rgb(var(--c-amber))' }}>Differs from total: {order.payment_note}</div>
          )}
        </div>
      )}
      {order.proof_path && (
        <div style={{ marginTop: 6 }}><ProofButton order={order} onError={onError} /></div>
      )}
    </div>
  )
}
