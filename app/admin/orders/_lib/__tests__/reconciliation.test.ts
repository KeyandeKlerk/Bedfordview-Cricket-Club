import { describe, expect, it } from 'vitest'
import type { AdminOrder } from '@/lib/db/commerce'
import { parseRandsToCents } from '../orders'
import { ageDays, reconcile, unpaidOlderThan } from '../reconciliation'

function order(o: Partial<AdminOrder>): AdminOrder {
  return {
    id: o.reference ?? 'x', reference: 'R1', status: 'paid', amount_total_cents: 10000, created_at: '2026-12-01T10:00:00Z',
    payment_method: 'eft', payment_amount_cents: 10000, payment_date: '2026-12-02', payment_note: null, proof_uploaded_at: null,
    items: [], ...o,
  } as AdminOrder
}

describe('reconcile', () => {
  const orders = [
    order({ reference: 'A', payment_date: '2026-12-02' }),
    order({ reference: 'B', payment_date: '2026-12-03', payment_method: 'cash', payment_amount_cents: 9000, payment_note: 'discount' }),
    order({ reference: 'C', payment_date: '2026-12-10', status: 'fulfilled', payment_amount_cents: 10000 }),
    order({ reference: 'D', payment_date: '2026-12-03', status: 'refunded' }),
    order({ reference: 'E', status: 'pending_payment', payment_date: null, payment_amount_cents: null, payment_method: null }),
  ]

  it('totals payments in the range and flags mismatches', () => {
    const r = reconcile(orders, { from: '2026-12-01', to: '2026-12-05' })
    expect(r.rows.map((o) => o.reference)).toEqual(['A', 'B'])
    expect(r.receivedCents).toBe(19000)
    expect(r.expectedCents).toBe(20000)
    expect(r.varianceCents).toBe(-1000)
    expect(r.mismatches).toBe(1)
    expect(r.refunded).toBe(1)
    expect(r.byMethod).toEqual([
      { method: 'cash', count: 1, receivedCents: 9000, expectedCents: 10000 },
      { method: 'eft', count: 1, receivedCents: 10000, expectedCents: 10000 },
    ])
  })

  it('treats empty bounds as open ended and ignores unpaid orders', () => {
    expect(reconcile(orders, { from: '', to: '' }).count).toBe(3)
  })
})

describe('unpaidOlderThan', () => {
  const now = new Date('2026-12-14T12:00:00Z')
  const pending = (reference: string, created_at: string) => order({ reference, status: 'pending_payment', created_at })
  it('lists old unpaid orders, oldest first', () => {
    const list = unpaidOlderThan([pending('new', '2026-12-13T12:00:00Z'), pending('old', '2026-12-01T12:00:00Z'), pending('mid', '2026-12-07T12:00:00Z'), order({ reference: 'paid' })], 7, now)
    expect(list.map((o) => o.reference)).toEqual(['old', 'mid'])
  })
  it('ages in whole days', () => expect(ageDays('2026-12-07T12:00:01Z', now)).toBe(6))
})

describe('parseRandsToCents', () => {
  it.each([['1200', 120000], ['1 200,50', 120050], ['R99.9', 9990], ['0', 0], ['12.345', null], ['-5', null], ['abc', null], ['', null]])('%s', (text, cents) => {
    expect(parseRandsToCents(text as string)).toBe(cents)
  })
})
