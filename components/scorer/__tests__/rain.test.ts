import { describe, expect, it } from 'vitest'
import { minOversForResult, rainContext, stoppedTarget } from '../rain'
import { dlsTarget } from '@/lib/cricket/dls'

describe('rain helpers', () => {
  it('context line, with "chasing" only in the second innings', () => {
    expect(rainContext({ battingName: 'Reiger Park', runs: 61, wickets: 2, overs: '8.0', target: 169 })).toBe('Reiger Park are 61/2 after 8.0 overs, chasing 169')
    expect(rainContext({ battingName: 'LDCC', runs: 12, wickets: 0, overs: '2.3', target: null })).toBe('LDCC are 12/0 after 2.3 overs')
  })

  it('overs needed for a result: all of a short match, 5 up to 20 overs, 20 of 50', () => {
    expect(minOversForResult(2)).toBe(2)
    expect(minOversForResult(20)).toBe(5)
    expect(minOversForResult(50)).toBe(20)
  })

  it('the target when play stopped is the DLS target for the overs faced', () => {
    expect(stoppedTarget(150, 20, 60)).toBe(dlsTarget(150, 20, 10))
    expect(stoppedTarget(150, 20, 63)).toBe(dlsTarget(150, 20, 10.5))
  })
})
