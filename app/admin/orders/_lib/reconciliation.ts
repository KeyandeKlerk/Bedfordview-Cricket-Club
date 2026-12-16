import type { AdminOrder as Order } from '@/lib/db/commerce'

export type MethodTotals = { method: string; count: number; receivedCents: number; expectedCents: number }
export type Reconciliation = {
  rows: Order[]
  byMethod: MethodTotals[]
  count: number
  receivedCents: number
  expectedCents: number
  /** Received minus expected over the listed orders (0 when every payment matched its total). */
  varianceCents: number
  mismatches: number
  /** Orders paid in the range and since refunded: listed apart, not in the totals. */
  refunded: number
}

const COUNTED = new Set(['paid', 'fulfilled'])

/** Payments recorded with a payment date in [from, to] (YYYY-MM-DD, inclusive; empty = open ended). */
export function reconcile(orders: Order[], range: { from: string; to: string }): Reconciliation {
  const inRange = orders.filter((o) => {
    if (!o.payment_date) return false
    if (range.from && o.payment_date < range.from) return false
    if (range.to && o.payment_date > range.to) return false
    return true
  })
  const rows = inRange
    .filter((o) => COUNTED.has(o.status))
    .sort((a, b) => (a.payment_date! < b.payment_date! ? -1 : a.payment_date! > b.payment_date! ? 1 : a.reference.localeCompare(b.reference)))
  const methods = new Map<string, MethodTotals>()
  let received = 0
  let expected = 0
  let mismatches = 0
  for (const o of rows) {
    const got = o.payment_amount_cents ?? 0
    received += got
    expected += o.amount_total_cents
    if (got !== o.amount_total_cents) mismatches++
    const m = o.payment_method ?? 'other'
    const t = methods.get(m) ?? { method: m, count: 0, receivedCents: 0, expectedCents: 0 }
    t.count++; t.receivedCents += got; t.expectedCents += o.amount_total_cents
    methods.set(m, t)
  }
  return {
    rows,
    byMethod: [...methods.values()].sort((a, b) => a.method.localeCompare(b.method)),
    count: rows.length,
    receivedCents: received,
    expectedCents: expected,
    varianceCents: received - expected,
    mismatches,
    refunded: inRange.filter((o) => o.status === 'refunded').length,
  }
}

const DAY_MS = 86_400_000

/** Whole days an order has been waiting (floor), as of `now`. */
export function ageDays(createdAt: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / DAY_MS))
}

/** Orders still awaiting payment that are at least `days` old, oldest first. */
export function unpaidOlderThan(orders: Order[], days: number, now: Date): Order[] {
  return orders
    .filter((o) => o.status === 'pending_payment' && ageDays(o.created_at, now) >= days)
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
}
