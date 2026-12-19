import { describe, expect, it } from 'vitest'
import { isRunOpponentName, isRunPlayerLastName, isRunTeamName, isRunEmail } from '../names'

describe('load test names', () => {
  it('matches only the exact names a run generates', () => {
    expect(isRunTeamName('Load test 1a2b3c4d')).toBe(true)
    expect(isRunTeamName('Load testers')).toBe(false)
    expect(isRunTeamName('Load test 1a2b3c4d extra')).toBe(false)
    expect(isRunOpponentName('Load test XI 1a2b3c4d')).toBe(true)
    expect(isRunOpponentName('Load test XI Hillcrest')).toBe(false)
    expect(isRunPlayerLastName('Load test 1a2b3c4d')).toBe(true)
    expect(isRunPlayerLastName('Load testing')).toBe(false)
    expect(isRunEmail('loadtest+1a2b3c4d-0@example.invalid')).toBe(true)
    expect(isRunEmail('loadtest+someone@gmail.com')).toBe(false)
  })
})
