
import type { OrdersState } from '../_lib/useOrders'

export function OrdersHero({ o }: { o: OrdersState }) {
  const { exportHref, view, setView } = o
  return (
    <div className="ord-hero">
      <div className="container">
        <div className="ord-hero-inner">
          <div>
            <div className="ord-eyebrow">Admin</div>
            <div className="ord-title">Orders</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-ghost" aria-pressed={view === 'reconcile'} onClick={() => setView(view === 'reconcile' ? 'orders' : 'reconcile')}>
              {view === 'reconcile' ? 'Back to orders' : 'Reconciliation'}
            </button>
            <a className="btn btn-ghost" href={exportHref} download>
              Export CSV
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
