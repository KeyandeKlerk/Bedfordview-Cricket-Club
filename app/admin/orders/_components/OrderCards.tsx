import { STATUS_CLASS, STATUS_LABEL, actionsFor, formatPrice, itemsText } from '../_lib/orders'
import { OrderActions } from './OrderActions'
import { PaymentDetails } from './PaymentDetails'
import { ProofBadge } from './ProofView'
import type { OrdersState } from '../_lib/useOrders'

export function OrderCards({ o }: { o: OrdersState }) {
  const { readOnly, isAdmin, loading, setError, expandedId, setExpandedId, handleDone, pageOrders } = o
  return (
      <div className="ord-cards">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} style={{ height: 120, background: 'rgb(var(--c-blue-mid) / 0.04)', borderRadius: 12 }} />
          ))
        ) : pageOrders.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 24px', color: 'rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)))', fontSize: 14 }}>
            No orders found.
          </div>
        ) : pageOrders.map(order => {
          const isExpanded = expandedId === order.id
          const itemsSummary = itemsText(order)
          return (
            <div key={order.id} className="ord-card">
              <div className="ord-card-head" onClick={() => setExpandedId(isExpanded ? null : order.id)}>
                <div>
                  <div className="ord-card-ref">{order.reference}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                    {order.customer_name || '—'} · {new Date(order.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                  <span className={`badge ${STATUS_CLASS[order.status] || 'badge-muted'}`}>
                    {STATUS_LABEL[order.status] || order.status}
                  </span>
                  {order.status === 'pending_payment' && <ProofBadge order={order} />}
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 800, color: 'rgb(var(--c-blue-bright))' }}>
                    {formatPrice(order.amount_total_cents)}
                  </span>
                </div>
              </div>
              {isExpanded && (
                <div className="ord-card-expand">
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 9, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 4 }}>Items</div>
                    <div style={{ color: 'var(--text)', fontSize: 12 }}>{itemsSummary}</div>
                  </div>
                  {order.shipping_address && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 9, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 4 }}>Ship to</div>
                      <div style={{ color: 'var(--text)', fontSize: 12, lineHeight: 1.6 }}>
                        {order.shipping_address}
                      </div>
                    </div>
                  )}
                  <PaymentDetails order={order} onError={setError} />
                  {order.customer_email && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 9, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 4 }}>Email</div>
                      <div style={{ color: 'var(--text)', fontSize: 12 }}>{order.customer_email}</div>
                    </div>
                  )}
                </div>
              )}
              {actionsFor(order.status, isAdmin).length > 0 && (
                <div className="ord-card-actions">
                  <OrderActions order={order} isAdmin={isAdmin} readOnly={readOnly} variant="card" onDone={handleDone} onError={setError} />
                </div>
              )}
            </div>
          )
        })}
      </div>
  )
}
