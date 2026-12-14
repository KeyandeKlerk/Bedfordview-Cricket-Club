import { STATUS_LABEL } from '../_lib/orders'
import type { OrdersState } from '../_lib/useOrders'

export function OrdersFilters({ o }: { o: OrdersState }) {
  const { setPage, proofOnly, setProofOnly, proofCount, statusFilter, typeFilter, dateFrom, setDateFrom, dateTo, setDateTo, searchInput, handleSearchChange, applyFilter } = o
  return (
      <div className="filters-bar">
        <div className="filter-tabs">
          {['all', 'pending_payment', 'paid', 'fulfilled', 'cancelled', 'refunded'].map(s => (
            <button
              key={s}
              className={`filter-tab${statusFilter === s ? ' active' : ''}`}
              onClick={() => applyFilter('status', s)}
            >
              {s === 'all' ? 'All' : STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="filter-tabs">
          <button
            className={`filter-tab${proofOnly ? ' active' : ''}`}
            aria-pressed={proofOnly}
            onClick={() => { setProofOnly(!proofOnly); setPage(1) }}
          >
            Proof uploaded ({proofCount})
          </button>
        </div>
        <div className="filter-tabs">
          {[['all', 'All Types'], ['kit', 'Kit'], ['membership', 'Membership']].map(([val, lbl]) => (
            <button
              key={val}
              className={`filter-tab${typeFilter === val ? ' active' : ''}`}
              onClick={() => applyFilter('type', val)}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="filters-row-2">
          <input
            className="date-input"
            type="date"
            value={dateFrom}
            onChange={e => { setDateFrom(e.target.value); setPage(1) }}
            title="From date"
          />
          <input
            className="date-input"
            type="date"
            value={dateTo}
            onChange={e => { setDateTo(e.target.value); setPage(1) }}
            title="To date"
          />
          <input
            className="search-input"
            type="search"
            aria-label="Search orders by name, reference or email" placeholder="Search name, ref, email..."
            value={searchInput}
            onChange={e => handleSearchChange(e.target.value)}
          />
        </div>
      </div>
  )
}
