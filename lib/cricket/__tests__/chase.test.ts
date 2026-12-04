import { describe, expect, it } from 'vitest'
import { chaseLine } from '../chase'

describe('chaseLine', () => {
  it('shows runs and balls needed with the target', () => {
    expect(chaseLine({ target: 129, runs: 87, legalBalls: 76, oversPerInnings: 20 })).toBe('Need 42 off 44 · target 129')
    expect(chaseLine({ target: 129, runs: 128, legalBalls: 117, oversPerInnings: 20 })).toBe('Need 1 off 3 · target 129')
  })
  it('is null without a target', () => {
    expect(chaseLine({ target: null, runs: 10, legalBalls: 12, oversPerInnings: 20 })).toBeNull()
  })
  it('says the target is reached', () => {
    expect(chaseLine({ target: 129, runs: 129, legalBalls: 100, oversPerInnings: 20 })).toBe('Target reached')
  })
  it('omits balls when overs are unlimited', () => {
    expect(chaseLine({ target: 129, runs: 87, legalBalls: 76, oversPerInnings: null })).toBe('Need 42 · target 129')
  })
})
