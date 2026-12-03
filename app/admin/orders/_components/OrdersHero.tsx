
import type { OrdersState } from '../_lib/useOrders'

export function OrdersHero({ o }: { o: OrdersState }) {
  const { exportHref } = o
  return (
    <div className="ord-hero">
      <div className="container">
        <div className="ord-hero-inner">
          <div>
            <div className="ord-eyebrow">Admin</div>
            <div className="ord-title">Orders</div>
          </div>
          <a className="btn btn-ghost" href={exportHref} download>
            Export CSV
          </a>
        </div>
      </div>
    </div>
  )
}
