import { describe, expect, it } from 'vitest'
import { parseArgs } from '../args'
import { renderReport } from '../report'
import type { Probe } from '../runner'
import type { StepMetrics } from '../stats'

const args = parseArgs(['--target', 'https://club.test', '--ref', 'abcref', '--plan', 'free', '--compute', 'nano'])
const target = { siteUrl: 'https://club.test', supabaseUrl: 'https://abcref.supabase.co', anonKey: 'ANONKEY123', serviceKey: 'SERVICEKEY456', ref: 'abcref' }
const metrics = (over: Partial<StepMetrics> = {}): StepMetrics => ({
  matches: 1, viewersPerMatch: 25, screenMs: [500, 900], deliveryMs: [100], missedEvents: 0, expectedEvents: 10,
  saveMs: [200], failedSaves: 0, readMs: [100], readErrors: 0, reads: 10, refusedConnections: 0, refusalReasons: [],
  pageLoadMs: [400], pageLoadErrors: 0, loopP95Ms: 10, baselineRttMs: 150, ...over,
})
const probe = (v: number, good: boolean, reasons: string[] = []): Probe => ({
  matches: 1, viewersPerMatch: v, metrics: metrics({ viewersPerMatch: v }), verdict: { good, machineLimited: false, reasons },
})

const run = {
  args, target, commit: 'abc1234', date: '2026-12-19', baselineRttMs: 150,
  results: [
    { matches: 1, best: 175, machineLimitedAt: null, lastReasons: ['3 live connections refused (CHANNEL_ERROR)'], probes: [probe(25, true), probe(200, false, ['3 live connections refused (CHANNEL_ERROR)'])] },
    { matches: 2, best: null, machineLimitedAt: null, lastReasons: ['ball to screen p95 4.0 s > 3 s'], probes: [probe(25, false, ['ball to screen p95 4.0 s > 3 s'])] },
    { matches: 4, best: 30, machineLimitedAt: 60, lastReasons: ['test machine busy'], probes: [] },
  ],
}

describe('renderReport', () => {
  const { markdown, json } = renderReport(run)
  it('leads with the answer table', () => {
    expect(markdown).toContain('| Matches | Viewers per match | First limit at the boundary |')
    expect(markdown).toContain('| 1 | 175 | 3 live connections refused (CHANNEL_ERROR) |')
  })
  it('says when even the first step failed', () => expect(markdown).toContain('| 2 | fails at 25 | ball to screen p95 4.0 s > 3 s |'))
  it('notes a machine-limited search', () => expect(markdown).toContain('limited by the test machine at 60'))
  it('records the settings', () => {
    expect(markdown).toMatch(/Plan: free/)
    expect(markdown).toMatch(/Compute: nano/)
    expect(markdown).toMatch(/abc1234/)
    expect(markdown).toMatch(/one ball every 20 s/)
  })
  it('never contains a key', () => {
    for (const s of [markdown, json]) {
      expect(s).not.toContain('ANONKEY123')
      expect(s).not.toContain('SERVICEKEY456')
    }
  })
  it('writes every probe to the JSON', () => expect(JSON.parse(json).results[0].probes).toHaveLength(2))
})

describe('renderReport edge cases', () => {
  const p = (over: Partial<StepMetrics>, machineLimited = false): Probe => ({
    matches: 1, viewersPerMatch: 25, metrics: metrics(over), verdict: { good: false, machineLimited, reasons: ['x'] },
  })
  it('shows balls that never reached a screen instead of Infinity', () => {
    const { markdown } = renderReport({ ...run, results: [{ matches: 1, best: null, machineLimitedAt: null, lastReasons: ['x'], probes: [p({ screenMs: [500, Infinity] })] }] })
    expect(markdown).not.toContain('Infinity')
    expect(markdown).toContain('never')
  })
  it('does not call a machine-limited first probe a site failure', () => {
    const { markdown } = renderReport({ ...run, results: [{ matches: 1, best: null, machineLimitedAt: 25, lastReasons: ['busy'], probes: [p({}, true)] }] })
    expect(markdown).toContain('| 1 | not measured |')
  })
  it('shows page load errors', () => {
    const { markdown } = renderReport({ ...run, results: [{ matches: 1, best: 25, machineLimitedAt: null, lastReasons: [], probes: [p({ pageLoadErrors: 3, pageLoadMs: [1, 2, 3, 4] })] }] })
    expect(markdown).toContain('75.0 %')
  })
})
