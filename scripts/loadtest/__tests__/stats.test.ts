import { describe, expect, it } from 'vitest'
import { judgeStep, percentile, type StepMetrics } from '../stats'
import type { Thresholds } from '../args'

const t: Thresholds = { screenP95Ms: 3000, missedPct: 1, readErrorPct: 1, saveP95Ms: 1000, loopP95Ms: 200 }
const ok = (): StepMetrics => ({
  matches: 1, viewersPerMatch: 25, screenMs: [500, 800, 1200], deliveryMs: [100], missedEvents: 0, expectedEvents: 100,
  saveMs: [200, 300], failedSaves: 0, readMs: [100], readErrors: 0, reads: 100, refusedConnections: 0,
  refusalReasons: [], pageLoadMs: [400], pageLoadErrors: 0, loopP95Ms: 20, baselineRttMs: 150,
})

describe('percentile', () => {
  it('uses nearest rank', () => {
    expect(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 95)).toBe(95)
    expect(percentile([5], 95)).toBe(5)
  })
  it('is null for no values', () => expect(percentile([], 95)).toBeNull())
})

describe('judgeStep', () => {
  it('passes a step inside every threshold', () => expect(judgeStep(ok(), t)).toEqual({ good: true, machineLimited: false, reasons: [] }))
  it('fails slow ball to screen', () => {
    const v = judgeStep({ ...ok(), screenMs: [3001] }, t)
    expect(v.good).toBe(false)
    expect(v.reasons).toContain('ball to screen p95 3.0 s > 3 s')
  })
  it('allows the baseline round trip on scorer saves', () => {
    expect(judgeStep({ ...ok(), saveMs: [1100] }, t).good).toBe(true)
    const v = judgeStep({ ...ok(), saveMs: [1200] }, t)
    expect(v.good).toBe(false)
    expect(v.reasons[0]).toMatch(/^scorer save p95/)
  })
  it('fails on a single failed save', () => expect(judgeStep({ ...ok(), failedSaves: 1 }, t).reasons).toContain('1 ball save failed after a retry'))
  it('fails on a refused connection, with the reason', () => {
    const v = judgeStep({ ...ok(), refusedConnections: 1, refusalReasons: ['too many connections'] }, t)
    expect(v.good).toBe(false)
    expect(v.reasons.join(' ')).toMatch(/too many connections/)
  })
  it('fails when more than 1% of events are missed', () => expect(judgeStep({ ...ok(), missedEvents: 2 }, t).good).toBe(false))
  it('fails when more than 1% of reads error', () => expect(judgeStep({ ...ok(), readErrors: 2 }, t).good).toBe(false))
  it('marks a busy test machine as machine limited', () => {
    expect(judgeStep({ ...ok(), loopP95Ms: 250 }, t)).toMatchObject({ good: false, machineLimited: true })
  })
  it('fails a step where no ball reached a viewer', () => expect(judgeStep({ ...ok(), screenMs: [] }, t).good).toBe(false))
})

describe('judgeStep: hung reads', () => {
  it('fails when more than 5 % of balls never reached the screen', () => {
    const screenMs = [...Array.from({ length: 90 }, () => 500), ...Array.from({ length: 10 }, () => Number.POSITIVE_INFINITY)]
    const v = judgeStep({ ...ok(), screenMs }, t)
    expect(v.good).toBe(false)
    expect(v.reasons.join(' ')).toMatch(/never reached/)
  })
})
