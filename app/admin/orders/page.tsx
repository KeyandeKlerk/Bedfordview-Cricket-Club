'use client'
import { useOrders } from './_lib/useOrders'
import { OrdersStyles } from './_components/OrdersStyles'
import { OrdersHero } from './_components/OrdersHero'
import { OrdersStats } from './_components/OrdersStats'
import { OrdersFilters } from './_components/OrdersFilters'
import { OrderCards } from './_components/OrderCards'
import { OrdersTable } from './_components/OrdersTable'
import { OrdersPagination } from './_components/OrdersPagination'

export default function AdminOrdersPage() {
  const o = useOrders()

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <OrdersStyles />

      {/* Hero */}
      <OrdersHero o={o} />

      <div className="container" style={{ paddingTop: 0 }}>

        {o.error && (
          <div className="error-banner">
            <span>⚠</span> {o.error}
          </div>
        )}

        <OrdersStats o={o} />

        {/* Filters */}
        <OrdersFilters o={o} />

        {/* Mobile card list (shown below 768px) */}
        <OrderCards o={o} />

        {/* Desktop table (hidden below 768px) */}
        <OrdersTable o={o} />

        {/* Pagination */}
        <OrdersPagination o={o} />
      </div>
    </div>
  )
}
