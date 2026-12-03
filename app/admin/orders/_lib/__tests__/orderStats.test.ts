import { describe, it, expect } from 'vitest'
import type { AdminOrder } from '@/lib/db/commerce'
import { computeStats, filterOrders, sizeBreakdownFor } from '../orderStats'
import { actionsFor } from '../orders'

function order(over: Partial<AdminOrder> & { category?: string; size?: string }): AdminOrder {
  const { category = 'kit', size = 'M', ...rest } = over
  return {
    id: Math.random().toString(36),
    reference: 'BCC-1',
    status: 'paid',
    amount_total_cents: 1000,
    customer_name: 'Ann',
    customer_email: 'ann@example.com',
    created_at: '2026-03-05T10:00:00Z',
    items: [{ id: 'i', order_id: 'o', product_id: 'p', size, qty: 2, unit_price_cents: 500, product: { name: 'Shirt', category } }],
    ...rest,
  } as unknown as AdminOrder
}

const none = { statusFilter: 'all', typeFilter: 'all', dateFrom: '', dateTo: '', search: '' }

describe('order stats', () => {
  it('filters by status, type, date and search text', () => {
    const rows = [
      order({ reference: 'A', status: 'paid' }),
      order({ reference: 'B', status: 'pending_payment' }),
      order({ reference: 'C', category: 'membership', created_at: '2026-04-01T00:00:00Z' }),
    ]
    expect(filterOrders(rows, { ...none, statusFilter: 'pending_payment' }).map(o => o.reference)).toEqual(['B'])
    expect(filterOrders(rows, { ...none, typeFilter: 'membership' }).map(o => o.reference)).toEqual(['C'])
    expect(filterOrders(rows, { ...none, dateFrom: '2026-04-01' }).map(o => o.reference)).toEqual(['C'])
    expect(filterOrders(rows, { ...none, search: ' b ' }).length).toBeGreaterThan(0)
  })

  it('sums confirmed revenue and pending value', () => {
    const s = computeStats([order({ status: 'paid' }), order({ status: 'fulfilled' }), order({ status: 'pending_payment' })], 3)
    expect(s).toMatchObject({ totalOrders: 3, confirmedRevenue: 2000, pendingValue: 1000, pendingCount: 1, activeMemberships: 3 })
  })

  it('counts kit sizes only, in size order', () => {
    const rows = [order({ size: 'L' }), order({ size: 'S' }), order({ size: 'L', category: 'membership' })]
    expect(sizeBreakdownFor(rows)).toEqual([{ label: 'S', value: 2 }, { label: 'L', value: 2 }])
  })

  it('offers refund only to admins', () => {
    expect(actionsFor('paid', false)).toEqual(['fulfil'])
    expect(actionsFor('paid', true)).toEqual(['fulfil', 'refund'])
    expect(actionsFor('cancelled', true)).toEqual([])
  })
})
