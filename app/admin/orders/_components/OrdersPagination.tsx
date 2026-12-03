import { ROWS_PER_PAGE } from '../_lib/orders'
import type { OrdersState } from '../_lib/useOrders'

export function OrdersPagination({ o }: { o: OrdersState }) {
  const { page, setPage, total, totalPages } = o
  if (totalPages <= 1) return null
  return (
        <div className="pagination">
          <span>Showing {Math.min((page - 1) * ROWS_PER_PAGE + 1, total)}–{Math.min(page * ROWS_PER_PAGE, total)} of {total} orders</span>
          <div className="page-btns">
            <button
              className="page-btn"
              disabled={page === 1}
              onClick={() => setPage(p => p - 1)}
            >
              ←
            </button>
            {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
              const pg = page <= 4 ? i + 1 : page + i - 3
              if (pg > totalPages) return null
              return (
                <button
                  key={pg}
                  className={`page-btn${pg === page ? ' active' : ''}`}
                  onClick={() => setPage(pg)}
                >
                  {pg}
                </button>
              )
            })}
            <button
              className="page-btn"
              disabled={page === totalPages}
              onClick={() => setPage(p => p + 1)}
            >
              →
            </button>
          </div>
        </div>
  )
}
