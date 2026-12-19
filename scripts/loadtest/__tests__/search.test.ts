import { describe, expect, it } from 'vitest'
import { searchLimit } from '../search'
import type { Verdict } from '../stats'

const good: Verdict = { good: true, machineLimited: false, reasons: [] }
const bad: Verdict = { good: false, machineLimited: false, reasons: ['ball to screen p95 4.0 s > 3 s'] }
const limitAt = (n: number) => async (v: number) => (v <= n ? good : bad)

describe('searchLimit', () => {
  it('doubles, then halves the gap to within 10 %', async () => {
    const r = await searchLimit(limitAt(180), 1000)
    expect(r.probes.slice(0, 4)).toEqual([25, 50, 100, 200])
    expect(r.best).toBeGreaterThanOrEqual(162)
    expect(r.best).toBeLessThanOrEqual(180)
    expect(r.machineLimitedAt).toBeNull()
  })
  it('reports no limit found when 25 already fails', async () => {
    expect(await searchLimit(limitAt(10), 1000)).toMatchObject({ best: null, probes: [25] })
  })
  it('stops at the ceiling without bisecting', async () => {
    const r = await searchLimit(limitAt(5000), 1000)
    expect(r.best).toBe(1000)
    expect(r.probes).toEqual([25, 50, 100, 200, 400, 800, 1000])
  })
  it('machine-limited step is not a site failure', async () => {
    const step = async (v: number): Promise<Verdict> => (v < 400 ? good : { good: false, machineLimited: true, reasons: ['test machine busy'] })
    const r = await searchLimit(step, 1000)
    expect(r).toMatchObject({ best: 200, machineLimitedAt: 400, lastReasons: ['test machine busy'] })
  })
  it('keeps the reasons of the first failing step', async () => {
    expect((await searchLimit(limitAt(30), 1000)).lastReasons).toEqual(bad.reasons)
  })
})
