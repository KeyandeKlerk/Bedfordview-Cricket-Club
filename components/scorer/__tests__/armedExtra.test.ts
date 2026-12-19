import { describe, expect, it } from 'vitest'
import { armedKeyLabel, combineArmed, undoPhrase } from '../armedExtra'
import type { BallEvent } from '@/lib/cricket/types'

describe('combineArmed', () => {
  it('wide + n runs = n + 1 wides, nothing off the bat', () => {
    expect(combineArmed('wide', 0)).toEqual({ type: 'wide', extrasRuns: 1, batRuns: 0 })
    expect(combineArmed('wide', 2)).toEqual({ type: 'wide', extrasRuns: 3, batRuns: 0 })
  })
  it('no ball + 4 = the no-ball plus 4 off the bat; byes off a no-ball are extras', () => {
    expect(combineArmed('no_ball', 4)).toEqual({ type: 'no_ball', extrasRuns: 1, batRuns: 4, noballRunsType: 'bat' })
    expect(combineArmed('no_ball', 2, 'leg_bye')).toEqual({ type: 'no_ball', extrasRuns: 3, batRuns: 0, noballRunsType: 'leg_bye' })
  })
  it('bye / leg bye + n = n extras, and never 0', () => {
    expect(combineArmed('bye', 1)).toEqual({ type: 'bye', extrasRuns: 1, batRuns: 0 })
    expect(combineArmed('leg_bye', 4)).toEqual({ type: 'leg_bye', extrasRuns: 4, batRuns: 0 })
    expect(combineArmed('bye', 0)).toBeNull()
  })
  it('labels the keys', () => {
    expect(armedKeyLabel('wide', 2)).toBe('+2')
    expect(armedKeyLabel('leg_bye', 1)).toBe('ran 1')
  })
})

describe('undoPhrase', () => {
  const b = (o: Partial<BallEvent>) => ({ runs_off_bat: 0, extras_runs: 0, extras_type: null, dismissal_type: null, ...o }) as BallEvent
  it('names the last event', () => {
    expect(undoPhrase(b({ runs_off_bat: 4 }))).toBe('4 runs')
    expect(undoPhrase(b({ runs_off_bat: 1 }))).toBe('1 run')
    expect(undoPhrase(b({}))).toBe('dot ball')
    expect(undoPhrase(b({ extras_type: 'wide', extras_runs: 1 }))).toBe('wide')
    expect(undoPhrase(b({ extras_type: 'wide', extras_runs: 3 }))).toBe('3 wides')
    expect(undoPhrase(b({ extras_type: 'no_ball', extras_runs: 1, runs_off_bat: 4 }))).toBe('no ball')
    expect(undoPhrase(b({ dismissal_type: 'bowled' }))).toBe('wicket')
  })
})
