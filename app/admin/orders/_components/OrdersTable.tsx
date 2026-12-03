import { OrderSkeleton } from '@/components/admin/OrderCharts'
import { STATUS_CLASS, STATUS_LABEL, formatPrice, formatDate, itemsText, orderType } from '../_lib/orders'
import { OrderActions } from './OrderActions'
import type { OrdersState } from '../_lib/useOrders'

export function OrdersTable({ o }: { o: OrdersState }) {
  const { readOnly, isAdmin, loading, setError, expandedId, setExpandedId, handleDone, pageOrders } = o
  return (
      <div className="ord-table-wrap">
        <table className="ord-table">
          <thead>
            <tr>
              <th>Reference</th>
              <th>Type</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => <OrderSkeleton key={i} />)
            ) : pageOrders.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '48px 24px', color: 'rgba(147,197,253,0.35)', fontSize: 14 }}>
                  No orders found.
                </td>
              </tr>
            ) : pageOrders.flatMap(order => {
              const isExpanded = expandedId === order.id
              const itemsSummary = itemsText(order)

              const rows = [
                <tr key={order.id} onClick={() => setExpandedId(isExpanded ? null : order.id)}>
                  <td>
                    <span className="ord-ref">{order.reference}</span>
                  </td>
                  <td>
                    <span className="badge badge-muted" style={{ textTransform: 'capitalize' }}>
                      {orderType(order)}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, marginBottom: 1 }}>{order.customer_name || '—'}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{order.customer_email || ''}</div>
                  </td>
                  <td style={{ maxWidth: 200, color: 'var(--muted)', fontSize: 12 }}>
                    {itemsSummary.length > 60 ? itemsSummary.slice(0, 60) + '...' : itemsSummary}
                  </td>
                  <td style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: '#60a5fa', whiteSpace: 'nowrap' }}>
                    {formatPrice(order.amount_total_cents)}
                  </td>
                  <td>
                    <span className={`badge ${STATUS_CLASS[order.status] || 'badge-muted'}`}>
                      {STATUS_LABEL[order.status] || order.status}
                    </span>
                  </td>
                  <td style={{ color: 'var(--muted)', whiteSpace: 'nowrap', fontSize: 12 }}>
                    {formatDate(order.created_at)}
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <OrderActions order={order} isAdmin={isAdmin} readOnly={readOnly} variant="row" onDone={handleDone} onError={setError} />
                  </td>
                </tr>,
              ]

              if (isExpanded) {
                rows.push(
                  <tr key={order.id + '-exp'} className="ord-expand">
                    <td colSpan={8}>
                      <div className="ord-expand-inner">
                        <div>
                          <div className="expand-title">Line Items</div>
                          {order.items.map((li, idx) => (
                            <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12 }}>
                              <span style={{ color: 'var(--text)' }}>
                                {li.product?.name || 'Item'}{li.size ? ` (${li.size})` : ''} ×{li.qty}
                              </span>
                              <span style={{ color: '#60a5fa', fontWeight: 600 }}>
                                {formatPrice(li.unit_price_cents * li.qty)}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div>
                          {order.shipping_address && (
                            <>
                              <div className="expand-title">Shipping Address</div>
                              <div style={{ color: 'var(--text)', lineHeight: 1.7, fontSize: 12 }}>
                                {order.shipping_address}
                              </div>
                            </>
                          )}
                          {order.paid_at && (
                            <div style={{ marginTop: 10 }}>
                              <div className="expand-title">Paid</div>
                              <div style={{ fontSize: 12, color: '#86efac' }}>{formatDate(order.paid_at)}</div>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )
              }

              return rows
            })}
          </tbody>
        </table>
      </div>
  )
}
