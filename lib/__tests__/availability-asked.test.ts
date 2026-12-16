import { expect, it } from 'vitest'
import { answerSummary, askedMatches } from '../availability-asked'

const ms = [{ id: 'f', team: { id: 'first' } }, { id: 'k', team: { id: 'kids' } }, { id: 'x', team: { id: 'extra' } }]
const ids = (teamIds: string[] | null, squads: string[]) => askedMatches(ms, teamIds, new Set(squads)).map(m => m.id)

it('a request to everyone is about every match', () => expect(ids(null, [])).toEqual(['f', 'k', 'x']))
it('otherwise about the player\'s own teams, and any match of a team that was not asked', () => {
  expect(ids(['first', 'kids'], ['kids'])).toEqual(['k', 'x'])
  expect(ids(['first', 'kids'], ['first', 'kids'])).toEqual(['f', 'k', 'x'])
})
it('someone who was not asked may answer for any of them', () => expect(ids(['first', 'kids'], ['other'])).toEqual(['f', 'k', 'x']))

it('sums up the answers of everyone a member answers for', () => {
  expect(answerSummary([])).toBeUndefined()
  expect(answerSummary([undefined, undefined])).toBeUndefined()
  expect(answerSummary(['available', 'available'])).toBe('available')
  expect(answerSummary(['available', 'unavailable'])).toBe('mixed')
  expect(answerSummary(['available', undefined])).toBe('partial')
})
