import { describe, expect, it } from 'vitest'
import { Collector } from '../collector'

const meta = { matches: 1, viewersPerMatch: 2, loopP95Ms: 10, baselineRttMs: 100 }
const saved = (ballId: string, matchId: string, savedAt: number) => ({ ballId, matchId, inningsId: 'i', savedAt, saveMs: 200 })

describe('Collector', () => {
  it('times each viewer from the save to the first refetch showing the ball', () => {
    const c = new Collector()
    c.watch('v1', 'm1', 0); c.watch('v2', 'm1', 0)
    c.ballSaved(saved('b1', 'm1', 1000))
    c.eventArrived('v1', 'b1', 1100); c.eventArrived('v2', 'b1', 1200)
    c.ballSeen('v1', 'b1', 1500); c.ballSeen('v1', 'b1', 2500); c.ballSeen('v2', 'b1', 1900)
    const m = c.snapshot(meta, 20_000)
    expect(m.screenMs.sort()).toEqual([500, 900])
    expect(m.deliveryMs.sort()).toEqual([100, 200])
    expect(m.expectedEvents).toBe(2)
    expect(m.missedEvents).toBe(0)
    expect(m.saveMs).toEqual([200])
  })
  it('counts a viewer that never got the event as missed', () => {
    const c = new Collector()
    c.watch('v1', 'm1', 0)
    c.ballSaved(saved('b1', 'm1', 1000))
    expect(c.snapshot(meta, 20_000)).toMatchObject({ expectedEvents: 1, missedEvents: 1 })
  })
  it('counts an event later than 10 s as missed', () => {
    const c = new Collector()
    c.watch('v1', 'm1', 0)
    c.ballSaved(saved('b1', 'm1', 1000))
    c.eventArrived('v1', 'b1', 12_000)
    expect(c.snapshot(meta, 20_000).missedEvents).toBe(1)
  })
  it('does not expect balls saved in the last 10 s of a step', () => {
    const c = new Collector()
    c.watch('v1', 'm1', 0)
    c.ballSaved(saved('b1', 'm1', 15_000))
    expect(c.snapshot(meta, 20_000)).toMatchObject({ expectedEvents: 0, missedEvents: 0 })
  })
  it('does not count an undone ball as missed', () => {
    const c = new Collector()
    c.watch('v1', 'm1', 0)
    c.ballSaved(saved('b1', 'm1', 1000))
    c.undone('b1')
    expect(c.snapshot(meta, 20_000)).toMatchObject({ expectedEvents: 0, missedEvents: 0 })
  })
  it('viewers follow a slot to its next match', () => {
    const c = new Collector()
    c.watch('v1', 'm1', 0)
    c.ballSaved(saved('old', 'm1', 1000)); c.eventArrived('v1', 'old', 1100)
    c.ballSaved(saved('gap', 'm2', 2000))
    c.watch('v1', 'm2', 3000)
    c.ballSaved(saved('late-old', 'm1', 3500))
    c.ballSaved(saved('new', 'm2', 4000)); c.eventArrived('v1', 'new', 4100)
    c.ballSeen('v1', 'gap', 4200); c.ballSeen('v1', 'old', 1200); c.ballSeen('v1', 'new', 4300)
    expect(c.snapshot(meta, 20_000)).toMatchObject({ expectedEvents: 2, missedEvents: 0, screenMs: [200, 300] })
  })
  it('keeps reads, refusals and page loads, and resets between steps', () => {
    const c = new Collector()
    c.read(120, true); c.read(300, false); c.refused('CHANNEL_ERROR'); c.pageLoad(400, true); c.pageLoad(900, false)
    expect(c.snapshot(meta, 0)).toMatchObject({ readMs: [120, 300], reads: 2, readErrors: 1, refusedConnections: 1, refusalReasons: ['CHANNEL_ERROR'], pageLoadMs: [400, 900], pageLoadErrors: 1 })
    c.reset()
    expect(c.snapshot(meta, 0)).toMatchObject({ reads: 0, refusedConnections: 0, pageLoadMs: [] })
  })
})

describe('Collector: balls never shown', () => {
  it('counts an expected ball a viewer never saw as never reaching the screen', () => {
    const c = new Collector()
    c.watch('v1', 'm1', 0); c.watch('v2', 'm1', 0)
    c.ballSaved(saved('b1', 'm1', 1000))
    c.eventArrived('v1', 'b1', 1100); c.eventArrived('v2', 'b1', 1100)
    c.ballSeen('v1', 'b1', 1500)
    const m = c.snapshot(meta, 20_000)
    expect(m.screenMs).toContain(500)
    expect(m.screenMs).toContain(Number.POSITIVE_INFINITY)
  })
})
