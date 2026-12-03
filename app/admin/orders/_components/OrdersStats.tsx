import { OrderBarChart, HorizontalBar } from '@/components/admin/OrderCharts'
import { formatPrice } from '../_lib/orders'
import type { OrdersState } from '../_lib/useOrders'

export function OrdersStats({ o }: { o: OrdersState }) {
  const { stats, monthlyRevenue, sizeBreakdown } = o
  return (
    <>
      <div className="stats-row">
        <div className="stat-card">
          <div className="stat-card-value">{stats.totalOrders}</div>
          <div className="stat-card-label">Total Orders</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-value">{formatPrice(stats.confirmedRevenue)}</div>
          <div className="stat-card-label">Confirmed Revenue</div>
          <div className="stat-card-sub">Paid + Fulfilled</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-value">{formatPrice(stats.pendingValue)}</div>
          <div className="stat-card-label">Pending payment</div>
          <div className="stat-card-sub">{stats.pendingCount} order{stats.pendingCount !== 1 ? 's' : ''}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-value">{stats.activeMemberships}</div>
          <div className="stat-card-label">Active Members</div>
        </div>
      </div>

      {/* Charts */}
      {(monthlyRevenue.length > 0 || sizeBreakdown.length > 0) && (
        <div className="charts-row">
          {monthlyRevenue.length > 0 && (
            <div className="chart-card">
              <OrderBarChart data={monthlyRevenue} label="Monthly Revenue (last 12 months)" />
            </div>
          )}
          {sizeBreakdown.length > 0 && (
            <div className="chart-card">
              <HorizontalBar data={sizeBreakdown} label="Kit Size Orders" />
            </div>
          )}
        </div>
      )}
    </>
  )
}
