import type { AdminOrder as Order } from '@/lib/db/commerce'
import { hasProofPending, orderType } from './orders'

export interface OrderFilters {
  statusFilter: string
  typeFilter: string
  dateFrom: string
  dateTo: string
  search: string
  /** Only orders awaiting payment that have proof of payment on file. */
  proofOnly?: boolean
}

export function filterOrders(allOrders: Order[], { statusFilter, typeFilter, dateFrom, dateTo, search, proofOnly }: OrderFilters): Order[] {
  const q = search.trim().toLowerCase()
  return allOrders.filter(o => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false
    if (proofOnly && !hasProofPending(o)) return false
    if (typeFilter !== 'all' && orderType(o) !== typeFilter) return false
    const day = o.created_at.slice(0, 10)
    if (dateFrom && day < dateFrom) return false
    if (dateTo && day > dateTo) return false
    if (q && !`${o.reference} ${o.customer_name} ${o.customer_email}`.toLowerCase().includes(q)) return false
    return true
  })
}

export function computeStats(allOrders: Order[], activeMemberships: number) {
  const confirmed = allOrders.filter(o => o.status === 'paid' || o.status === 'fulfilled')
  const pending = allOrders.filter(o => o.status === 'pending_payment')
  return {
    totalOrders: allOrders.length,
    confirmedRevenue: confirmed.reduce((sum, o) => sum + o.amount_total_cents, 0),
    pendingValue: pending.reduce((sum, o) => sum + o.amount_total_cents, 0),
    pendingCount: pending.length,
    activeMemberships,
  }
}

export function monthlyRevenueFor(allOrders: Order[]) {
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
}

export function sizeBreakdownFor(allOrders: Order[]) {
  const counts: Record<string, number> = {}
  for (const o of allOrders) {
    for (const item of o.items) {
      if (item.size && item.product?.category === 'kit') counts[item.size] = (counts[item.size] || 0) + item.qty
    }
  }
  return ['XS', 'S', 'M', 'L', 'XL', 'XXL'].filter(sz => counts[sz] !== undefined).map(sz => ({ label: sz, value: counts[sz] }))
}
