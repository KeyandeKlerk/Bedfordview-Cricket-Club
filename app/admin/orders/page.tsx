'use client'
import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { PAGE_SIZE } from '@/lib/db/paging'
import { hasCapability } from '@/lib/db/session'
import {
  cancelOrder, fulfilOrder, listMemberships, listOrdersAdminWithItems, markOrderPaid, refundOrder,
  type AdminOrder as Order,
} from '@/lib/db/commerce'
import { OrderBarChart, HorizontalBar, OrderSkeleton } from '@/components/admin/OrderCharts'

type OrderAction = 'pay' | 'fulfil' | 'cancel' | 'refund'

const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Pending payment',
  paid: 'Paid',
  fulfilled: 'Fulfilled',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
}

const STATUS_CLASS: Record<string, string> = {
  pending_payment: 'badge-gold',
  paid: 'badge-blue',
  fulfilled: 'badge-blue',
  cancelled: 'badge-muted',
  refunded: 'badge-muted',
}

const PAGE_LIMIT = 10   // list pages of 100 orders pulled into the admin view
const ROWS_PER_PAGE = 20

function formatPrice(cents: number) {
  return `R ${(cents / 100).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
}

function orderType(o: Order): 'kit' | 'membership' {
  return o.items.some(i => i.product?.category === 'membership') ? 'membership' : 'kit'
}

function itemsText(o: Order): string {
  return o.items.map(li => `${li.product?.name || 'Item'}${li.size ? ` (${li.size})` : ''} ×${li.qty}`).join(', ')
}

const ACTION_COPY: Record<OrderAction, { label: string; prompt: string; confirm: string; field: string | null }> = {
  pay:    { label: 'Mark Paid', prompt: 'Payment reference', confirm: 'Confirm paid', field: 'e.g. EFT ref' },
  fulfil: { label: 'Fulfil', prompt: '', confirm: 'Confirm fulfil', field: null },
  cancel: { label: 'Cancel', prompt: 'Reason', confirm: 'Confirm cancel', field: 'Why is it cancelled?' },
  refund: { label: 'Refund', prompt: 'Reason', confirm: 'Confirm refund', field: 'Why is it refunded?' },
}

/** Which transitions apply to an order's status; refund is admin-only (the RPC enforces it as well). */
function actionsFor(status: string, isAdmin: boolean): OrderAction[] {
  if (status === 'pending_payment') return ['pay', 'cancel']
  if (status === 'paid') return isAdmin ? ['fulfil', 'refund'] : ['fulfil']
  if (status === 'fulfilled') return isAdmin ? ['refund'] : []
  return []
}

/** Order transition buttons with an inline confirm step (reference / reason) instead of dialogs. */
function OrderActions({ order, isAdmin, readOnly, onDone, onError, variant }: {
  order: Order; isAdmin: boolean; readOnly: boolean; variant: 'row' | 'card'
  onDone: (id: string) => void; onError: (msg: string) => void
}) {
  const [pending, setPending] = useState<OrderAction | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const cls = variant === 'row' ? 'action-btn' : 'ord-card-action-btn'
  const actions = actionsFor(order.status, isAdmin)
  if (actions.length === 0) return null
  const hint = readOnly ? READ_ONLY_HINT : undefined

  async function run(action: OrderAction) {
    setBusy(true)
    try {
      const db = createBrowserDb()
      if (action === 'pay') await markOrderPaid(db, order.id, text.trim())
      else if (action === 'fulfil') await fulfilOrder(db, order.id)
      else if (action === 'cancel') await cancelOrder(db, order.id, text.trim())
      else await refundOrder(db, order.id, text.trim())
      setPending(null); setText('')
      onDone(order.id)
    } catch (e) { onError(toDbError(e).message) }
    setBusy(false)
  }

  if (pending) {
    const copy = ACTION_COPY[pending]
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        {copy.field && (
          <input
            className="date-input"
            aria-label={copy.prompt}
            placeholder={copy.field}
            value={text}
            onChange={e => setText(e.target.value)}
            style={{ minWidth: 140 }}
          />
        )}
        <button className={`${cls} ${pending === 'fulfil' ? 'fulfill' : pending === 'pay' ? 'pay' : 'cancel'}`} onClick={() => run(pending)} disabled={busy || readOnly} title={hint}>
          {busy ? '...' : copy.confirm}
        </button>
        <button className={cls} onClick={() => { setPending(null); setText('') }} disabled={busy}>Back</button>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {actions.map(a => (
        <button
          key={a}
          className={`${cls} ${a === 'pay' ? 'pay' : a === 'fulfil' ? 'fulfill' : 'cancel'}`}
          onClick={() => setPending(a)}
          disabled={readOnly}
          title={hint}
        >
          {ACTION_COPY[a].label}
        </button>
      ))}
    </div>
  )
}

export default function AdminOrdersPage() {
  const { readOnly } = useClubStatus()
  const isAdmin = hasCapability(useSession(), 'admin')
  const [allOrders, setAllOrders] = useState<Order[]>([])
  const [activeMemberships, setActiveMemberships] = useState(0)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const db = createBrowserDb()
      const rows: Order[] = []
      for (let pg = 0; pg < PAGE_LIMIT; pg++) {
        const chunk = await listOrdersAdminWithItems(db, { page: pg })
        rows.push(...chunk)
        if (chunk.length < PAGE_SIZE) break
      }
      setAllOrders(rows)
      let active = 0
      for (let pg = 0; pg < PAGE_LIMIT; pg++) {
        const chunk = await listMemberships(db, { page: pg })
        active += chunk.filter(m => m.status === 'active').length
        if (chunk.length < PAGE_SIZE) break
      }
      setActiveMemberships(active)
    } catch (e) { setError(toDbError(e).message) }
    setLoading(false)
  }, [])

  /* eslint-disable react-hooks/set-state-in-effect -- initial load; state is set after awaited fetches */
  useEffect(() => { load() }, [load])
  /* eslint-enable react-hooks/set-state-in-effect */

  const orders = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allOrders.filter(o => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false
      if (typeFilter !== 'all' && orderType(o) !== typeFilter) return false
      const day = o.created_at.slice(0, 10)
      if (dateFrom && day < dateFrom) return false
      if (dateTo && day > dateTo) return false
      if (q && !`${o.reference} ${o.customer_name} ${o.customer_email}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [allOrders, statusFilter, typeFilter, dateFrom, dateTo, search])

  const total = orders.length
  const pageOrders = orders.slice((page - 1) * ROWS_PER_PAGE, page * ROWS_PER_PAGE)

  const stats = useMemo(() => {
    const confirmed = allOrders.filter(o => o.status === 'paid' || o.status === 'fulfilled')
    const pending = allOrders.filter(o => o.status === 'pending_payment')
    return {
      totalOrders: allOrders.length,
      confirmedRevenue: confirmed.reduce((sum, o) => sum + o.amount_total_cents, 0),
      pendingValue: pending.reduce((sum, o) => sum + o.amount_total_cents, 0),
      pendingCount: pending.length,
      activeMemberships,
    }
  }, [allOrders, activeMemberships])

  const monthlyRevenue = useMemo(() => {
    const now = new Date()
    const months: { label: string; value: number }[] = []
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const monthStart = new Date(d.getFullYear(), d.getMonth(), 1)
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 1)
      const revenue = allOrders
        .filter(o => {
          if (o.status !== 'paid' && o.status !== 'fulfilled') return false
          const created = new Date(o.created_at)
          return created >= monthStart && created < monthEnd
        })
        .reduce((sum, o) => sum + o.amount_total_cents, 0)
      months.push({ label: d.toLocaleDateString('en-ZA', { month: 'short' }), value: revenue })
    }
    return months
  }, [allOrders])

  const sizeBreakdown = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const o of allOrders) {
      for (const item of o.items) {
        if (item.size && item.product?.category === 'kit') counts[item.size] = (counts[item.size] || 0) + item.qty
      }
    }
    return ['XS', 'S', 'M', 'L', 'XL', 'XXL'].filter(sz => counts[sz] !== undefined).map(sz => ({ label: sz, value: counts[sz] }))
  }, [allOrders])

  function handleSearchChange(val: string) {
    setSearchInput(val)
    if (searchTimeout.current) clearTimeout(searchTimeout.current)
    searchTimeout.current = setTimeout(() => {
      setSearch(val)
      setPage(1)
    }, 400)
  }

  function applyFilter(key: string, val: string) {
    if (key === 'status') setStatusFilter(val)
    if (key === 'type') setTypeFilter(val)
    setPage(1)
  }

  // Transitions run as RPCs; reload so statuses, paid dates and membership counts all come from the database.
  function handleDone() {
    load()
  }

  const exportHref = `/api/orders/export?${new URLSearchParams({
    ...(dateFrom && { from: dateFrom }),
    ...(dateTo && { to: dateTo }),
  })}`

  const totalPages = Math.ceil(total / ROWS_PER_PAGE)

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <style>{`
        .ord-hero {
          position: relative;
          padding: 36px 0 32px;
          border-bottom: 1px solid var(--border);
          background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
          overflow: hidden;
        }
        .ord-hero::before {
          content: '';
          position: absolute; inset: 0;
          background: radial-gradient(ellipse at 70% 50%, rgba(37,99,235,0.08) 0%, transparent 65%);
          pointer-events: none;
        }
        .ord-hero-inner {
          position: relative; z-index: 1;
          display: flex; align-items: flex-end; justify-content: space-between;
          gap: 16px; flex-wrap: wrap;
        }
        .ord-eyebrow {
          font-family: var(--font-display);
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase;
          color: var(--sky); margin-bottom: 8px;
          display: flex; align-items: center; gap: 8px;
        }
        .ord-eyebrow::before {
          content: '';
          display: inline-block;
          width: 18px; height: 1px; background: var(--sky);
        }
        .ord-title {
          font-family: var(--font-display);
          font-size: clamp(28px, 5vw, 44px);
          font-weight: 800; line-height: 1.05;
          color: var(--text); letter-spacing: -0.02em;
        }
        /* Stats row — 2x2 on mobile, 4 across on desktop */
        .stats-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          margin: 20px 0;
        }
        @media (min-width: 768px) {
          .stats-row {
            grid-template-columns: repeat(4, 1fr);
            gap: 14px;
            margin: 24px 0;
          }
        }
        .stat-card {
          background: rgba(5,18,42,0.7);
          border: 1px solid var(--border);
          border-radius: 12px;
          padding: 16px 18px;
          position: relative; overflow: hidden;
        }
        .stat-card::before {
          content: '';
          position: absolute; top: 0; left: 0; right: 0; height: 2px;
          background: linear-gradient(90deg, #2563eb, #38bdf8, transparent);
        }
        .stat-card-value {
          font-family: var(--font-display);
          font-size: clamp(16px, 3.5vw, 24px); font-weight: 800;
          color: #60a5fa; line-height: 1;
          margin-bottom: 5px;
          word-break: break-all;
        }
        .stat-card-label {
          font-family: var(--font-display);
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: var(--muted);
        }
        .stat-card-sub {
          font-size: 11px; color: rgba(147,197,253,0.5);
          margin-top: 3px;
        }
        /* Charts — hidden on mobile to avoid clutter */
        .charts-row {
          display: none;
        }
        @media (min-width: 768px) {
          .charts-row {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
            margin-bottom: 24px;
          }
        }
        .chart-card {
          background: rgba(5,18,42,0.7);
          border: 1px solid var(--border);
          border-radius: 12px;
          padding: 18px 20px;
        }
        /* Filters — stacked on mobile, inline on desktop */
        .filters-bar {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 16px 0;
          border-bottom: 1px solid var(--border);
          margin-bottom: 16px;
        }
        @media (min-width: 900px) {
          .filters-bar {
            flex-direction: row;
            flex-wrap: wrap;
            align-items: center;
          }
        }
        .filter-tabs {
          display: flex; gap: 4px; flex-wrap: wrap;
        }
        .filter-tab {
          padding: 9px 14px; border-radius: 7px;
          border: 1px solid var(--border);
          background: rgba(255,255,255,0.02);
          color: var(--muted);
          font-family: var(--font-display);
          font-size: 12px; font-weight: 700;
          cursor: pointer; transition: all 0.15s;
          min-height: 40px;
          white-space: nowrap;
          touch-action: manipulation;
        }
        .filter-tab:hover { border-color: rgba(59,130,246,0.3); color: var(--text); }
        .filter-tab.active {
          border-color: rgba(59,130,246,0.5);
          background: rgba(37,99,235,0.14);
          color: #93c5fd;
        }
        .filter-sep {
          display: none;
        }
        @media (min-width: 900px) {
          .filter-sep {
            display: block;
            width: 1px; height: 28px;
            background: var(--border);
            align-self: center;
          }
        }
        .filters-row-2 {
          display: flex; gap: 8px; align-items: center; flex-wrap: wrap;
        }
        .search-input {
          flex: 1; min-width: 0;
          padding: 10px 14px;
          background: rgba(10,22,40,0.8);
          border: 1px solid rgba(59,130,246,0.2);
          border-radius: 8px;
          color: var(--text);
          font-family: var(--font-body);
          font-size: 14px;
          outline: none;
          transition: border-color 0.15s;
          min-height: 44px;
        }
        .search-input:focus { border-color: rgba(96,165,250,0.5); }
        .search-input::placeholder { color: rgba(147,197,253,0.3); }
        .date-input {
          padding: 10px 10px;
          background: rgba(10,22,40,0.8);
          border: 1px solid rgba(59,130,246,0.2);
          border-radius: 8px;
          color: var(--text);
          font-family: var(--font-body);
          font-size: 13px;
          outline: none;
          min-height: 44px;
          flex: 1;
        }
        @media (min-width: 640px) {
          .date-input { max-width: 145px; flex: none; }
          .search-input { max-width: 280px; }
        }
        .date-input:focus { border-color: rgba(96,165,250,0.5); }
        /* Table — hidden on mobile, visible on desktop */
        .ord-table-wrap {
          display: none;
        }
        @media (min-width: 768px) {
          .ord-table-wrap {
            display: block;
            background: rgba(5,18,42,0.7);
            border: 1px solid var(--border);
            border-radius: 12px;
            overflow: hidden;
            overflow-x: auto;
          }
        }
        .ord-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 700px; }
        .ord-table th {
          font-family: var(--font-display);
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgba(147,197,253,0.45);
          text-align: left;
          padding: 12px 14px;
          border-bottom: 1px solid var(--border);
          white-space: nowrap;
        }
        .ord-table td {
          padding: 12px 14px;
          border-bottom: 1px solid rgba(59,130,246,0.06);
          color: var(--text);
          vertical-align: top;
        }
        .ord-table tbody tr:hover { background: rgba(37,99,235,0.03); }
        .ord-table tbody tr:last-child td { border-bottom: none; }
        .ord-ref {
          font-family: monospace;
          font-size: 12px; font-weight: 600;
          color: #93c5fd;
          cursor: pointer;
          text-decoration: underline;
          text-underline-offset: 2px;
        }
        .ord-ref:hover { color: #60a5fa; }
        .action-btn {
          display: inline-flex; align-items: center;
          padding: 5px 10px; border-radius: 6px;
          border: 1px solid var(--border);
          background: rgba(255,255,255,0.02);
          color: var(--muted);
          font-family: var(--font-display);
          font-size: 10px; font-weight: 700;
          cursor: pointer; transition: all 0.15s;
          min-height: 28px;
          white-space: nowrap;
          margin-right: 4px; margin-bottom: 4px;
          touch-action: manipulation;
        }
        .action-btn:hover { border-color: rgba(59,130,246,0.3); color: var(--text); }
        .action-btn.pay { background: rgba(37,99,235,0.12); border-color: rgba(59,130,246,0.3); color: #93c5fd; }
        .action-btn.pay:hover { background: rgba(37,99,235,0.22); }
        .action-btn.fulfill { background: rgba(34,197,94,0.1); border-color: rgba(34,197,94,0.3); color: #86efac; }
        .action-btn.fulfill:hover { background: rgba(34,197,94,0.2); }
        .action-btn.cancel { color: rgba(252,165,165,0.6); border-color: rgba(239,68,68,0.15); }
        .action-btn.cancel:hover { background: rgba(239,68,68,0.1); border-color: rgba(239,68,68,0.3); color: #fca5a5; }
        .action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        /* Expanded row */
        .ord-expand {
          background: rgba(37,99,235,0.04);
          border-top: none;
        }
        .ord-expand td {
          padding: 0;
          border-bottom: 1px solid rgba(59,130,246,0.1);
        }
        .ord-expand-inner {
          padding: 14px 14px 16px;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
          font-size: 12px;
        }
        .expand-title {
          font-family: var(--font-display);
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: var(--muted); margin-bottom: 8px;
        }

        /* Mobile order cards — shown below 768px, hidden above */
        .ord-cards { display: flex; flex-direction: column; gap: 12px; }
        @media (min-width: 768px) { .ord-cards { display: none; } }
        .ord-card {
          background: rgba(5,18,42,0.75);
          border: 1px solid var(--border);
          border-radius: 12px;
          overflow: hidden;
          position: relative;
        }
        .ord-card::before {
          content: '';
          position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgba(59,130,246,0.25), transparent);
        }
        .ord-card-head {
          padding: 12px 14px;
          display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
          border-bottom: 1px solid rgba(59,130,246,0.08);
          cursor: pointer;
        }
        .ord-card-ref {
          font-family: monospace;
          font-size: 13px; font-weight: 700;
          color: #93c5fd; flex: 1;
        }
        .ord-card-meta {
          padding: 10px 14px;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px 12px;
        }
        .ord-meta-item { }
        .ord-meta-label {
          font-family: var(--font-display);
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.12em; text-transform: uppercase;
          color: var(--muted); margin-bottom: 3px;
        }
        .ord-meta-value {
          font-size: 13px; color: var(--text);
          line-height: 1.3;
        }
        .ord-card-actions {
          padding: 10px 14px 12px;
          border-top: 1px solid rgba(59,130,246,0.08);
          display: flex; gap: 8px; flex-wrap: wrap;
        }
        .ord-card-action-btn {
          flex: 1;
          padding: 10px 12px; border-radius: 8px;
          border: 1px solid var(--border);
          background: rgba(255,255,255,0.02);
          color: var(--muted);
          font-family: var(--font-display);
          font-size: 12px; font-weight: 700;
          cursor: pointer; transition: all 0.15s;
          min-height: 44px;
          text-align: center;
          white-space: nowrap;
          touch-action: manipulation;
        }
        .ord-card-action-btn.pay { background: rgba(37,99,235,0.12); border-color: rgba(59,130,246,0.3); color: #93c5fd; }
        .ord-card-action-btn.fulfill { background: rgba(34,197,94,0.1); border-color: rgba(34,197,94,0.3); color: #86efac; }
        .ord-card-action-btn.cancel { color: rgba(252,165,165,0.7); border-color: rgba(239,68,68,0.2); }
        .ord-card-action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .ord-card-expand {
          padding: 10px 14px 14px;
          border-top: 1px solid rgba(59,130,246,0.06);
          background: rgba(37,99,235,0.03);
          font-size: 12px;
        }

        /* Pagination */
        .pagination {
          display: flex; align-items: center; justify-content: space-between;
          padding: 16px 0;
          font-size: 13px;
          color: var(--muted);
          flex-wrap: wrap; gap: 10px;
        }
        .page-btns { display: flex; gap: 6px; }
        .page-btn {
          width: 40px; height: 40px; border-radius: 8px;
          border: 1px solid var(--border);
          background: rgba(255,255,255,0.02);
          color: var(--muted);
          font-family: var(--font-display);
          font-size: 12px; font-weight: 700;
          cursor: pointer; transition: all 0.15s;
          display: flex; align-items: center; justify-content: center;
          touch-action: manipulation;
        }
        .page-btn:hover { border-color: rgba(59,130,246,0.3); color: var(--text); }
        .page-btn.active { border-color: rgba(59,130,246,0.5); background: rgba(37,99,235,0.14); color: #93c5fd; }
        .page-btn:disabled { opacity: 0.35; cursor: not-allowed; }
        .error-banner {
          background: rgba(239,68,68,0.1);
          border: 1px solid rgba(239,68,68,0.28);
          color: #fca5a5;
          padding: 12px 16px; border-radius: 8px;
          font-size: 13px; margin-bottom: 16px;
        }
      `}</style>

      {/* Hero */}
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

      <div className="container" style={{ paddingTop: 0 }}>

        {error && (
          <div className="error-banner">
            <span>⚠</span> {error}
          </div>
        )}

        {/* Stats */}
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

        {/* Filters */}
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
              placeholder="Search name, ref, email..."
              value={searchInput}
              onChange={e => handleSearchChange(e.target.value)}
            />
          </div>
        </div>

        {/* Mobile card list (shown below 768px) */}
        <div className="ord-cards">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} style={{ height: 120, background: 'rgba(59,130,246,0.04)', borderRadius: 12 }} />
            ))
          ) : pageOrders.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 24px', color: 'rgba(147,197,253,0.35)', fontSize: 14 }}>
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
                    <span style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 800, color: '#60a5fa' }}>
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
                    {order.customer_email && (
                      <div>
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

        {/* Desktop table (hidden below 768px) */}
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

        {/* Pagination */}
        {totalPages > 1 && (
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
        )}
      </div>
    </div>
  )
}
