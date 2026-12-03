import { describe, expect, it } from 'vitest'
import { inningsBreakTarget, pickActiveInnings } from '../publicInnings'

const i1 = { id: 'i1', innings_number: 1, status: 'completed', target: null }
const i2pending = { id: 'i2', innings_number: 2, status: 'pending', target: 151 }
const i2live = { ...i2pending, status: 'in_progress' }

describe('pickActiveInnings', () => {
  it('follows the innings in progress', () => {
    expect(pickActiveInnings([i1, i2live], null, 'in_progress')?.id).toBe('i2')
  })
  it('innings break: shows the completed innings, not the pending one', () => {
    expect(pickActiveInnings([i1, i2pending], null, 'innings_break')?.id).toBe('i1')
  })
  it('a tab the viewer chose wins', () => {
    expect(pickActiveInnings([i1, i2pending], 'i2', 'innings_break')?.id).toBe('i2')
  })
  it('completed match: the last innings; nothing yet: undefined', () => {
    expect(pickActiveInnings([i1, { ...i2live, status: 'completed' }], null, 'completed')?.id).toBe('i2')
    expect(pickActiveInnings([], null, 'upcoming')).toBeUndefined()
  })
})

describe('inningsBreakTarget', () => {
  it('uses the next innings target, falling back to runs + 1', () => {
    expect(inningsBreakTarget([i1, i2pending], i1, 150)).toBe(151)
    expect(inningsBreakTarget([i1, { ...i2pending, target: null }], i1, 150)).toBe(151)
  })
})
