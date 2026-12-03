import { describe, expect, it } from 'vitest'
import { outstandingFeesCsv } from '../outstanding-fees'
import type { OutstandingFee } from '../db/commerce'

const row = (over: Partial<OutstandingFee>): OutstandingFee => ({
  player_id: 'p', first_name: 'Ann', last_name: 'Bee', is_junior: false, status: 'none', tier: null, valid_until: null,
  order_id: null, order_reference: null, amount_cents: null, order_created_at: null, ...over,
})

describe('outstandingFeesCsv', () => {
  it('has a BOM, a header and one quoted line per row', () => {
    const csv = outstandingFeesCsv([
      row({ status: 'unpaid', tier: 'senior', order_reference: 'LDCC-2026-00001', amount_cents: 120000, order_created_at: '2026-11-02T08:00:00Z' }),
      row({ first_name: 'Cal', status: 'expired', tier: 'junior', valid_until: '2026-10-31T22:00:00Z', is_junior: true }),
    ])
    expect(csv.startsWith('﻿"First name","Last name"')).toBe(true)
    const lines = csv.trim().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toBe('"Ann","Bee","no","Order awaiting payment","senior","","LDCC-2026-00001","1200.00","2026-11-02"')
    expect(lines[2]).toBe('"Cal","Bee","yes","Membership ended","junior","2026-10-31","","",""')
  })
  it('guards against formula injection in names', () => {
    expect(outstandingFeesCsv([row({ first_name: '=HYPERLINK("x")' })])).toContain(`"'=HYPERLINK(""x"")"`)
  })
})
