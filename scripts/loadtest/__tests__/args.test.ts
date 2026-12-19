import { describe, expect, it } from 'vitest'
import { parseArgs } from '../args'

const base = ['--target', 'https://x.test', '--ref', 'abc', '--plan', 'free', '--compute', 'nano']

describe('parseArgs', () => {
  it('fills the defaults', () => {
    const a = parseArgs(base)
    expect(a).toMatchObject({
      target: 'https://x.test', ref: 'abc', plan: 'free', compute: 'nano',
      matches: [1, 2, 4, 8], maxViewers: 1000, stepMinutes: 3, ballSeconds: 20, undoRate: 0.02,
      pageLoads: true, out: 'docs/capacity', cleanup: false,
      thresholds: { screenP95Ms: 3000, missedPct: 1, readErrorPct: 1, saveP95Ms: 1000, loopP95Ms: 200 },
    })
  })
  it('reads a list of match counts', () => {
    expect(parseArgs([...base, '--matches', '1,3']).matches).toEqual([1, 3])
  })
  it('turns page loads off', () => {
    expect(parseArgs([...base, '--no-page-loads']).pageLoads).toBe(false)
  })
  it('needs --plan unless cleaning up', () => {
    expect(() => parseArgs(['--target', 'https://x.test', '--ref', 'abc', '--compute', 'nano'])).toThrow(/--plan/)
    expect(parseArgs(['--ref', 'abc', '--cleanup']).cleanup).toBe(true)
  })
  it('refuses an undo rate outside 0..1', () => {
    expect(() => parseArgs([...base, '--undo-rate', '2'])).toThrow(/undo-rate/)
  })
  it('refuses an unknown flag', () => {
    expect(() => parseArgs([...base, '--nope', '1'])).toThrow(/--nope/)
  })
})
