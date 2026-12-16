import { expect, it } from 'vitest'
import type { Competition, TeamWithEntries } from '../db/club'
import { competitionsFor, newRow, resolveRow, rowProblem, type Shared } from '../fixture-day'

const comp = (id: string, category = 'senior') => ({ id, name: id, category }) as Competition
const team = (...entries: string[]) => ({ id: 't', name: 'T', category: 'senior', entries: entries.map((c) => ({ competition: { id: c, name: c, season_id: 's' } })) }) as unknown as TeamWithEntries
const shared: Shared = { opponentId: 'o', groundId: 'g', time: '09:00', side: 'home' }
const comps = [comp('b'), comp('a'), comp('kids', 'junior')]

it('chooses the competition when the team is in exactly one of this season\'s', () => {
  expect(newRow(team('a'), comps).competitionId).toBe('a')
  expect(newRow(team('a', 'b'), comps).competitionId).toBe('')
  expect(newRow(team('last-season'), comps).competitionId).toBe('')
  expect(newRow(team('a', 'last-season'), comps).competitionId).toBe('a')
})

it('offers the team\'s own competitions first, then others of its kind', () => {
  expect(competitionsFor(team('b'), comps).map((c) => c.id)).toEqual(['b', 'a'])
  expect(competitionsFor(team('kids'), comps).map((c) => c.id)).toEqual(['kids', 'a', 'b'])
})

it('a row keeps its own values, an empty ground included', () => {
  const row = { ...newRow(team('a'), comps), groundId: '', side: 'away' as const }
  expect(resolveRow(row, { ...shared, groundId: 'other', time: '10:00' })).toEqual({ opponentId: 'o', groundId: '', time: '10:00', side: 'away' })
})

it('says what is missing', () => {
  const row = newRow(team(), comps)
  expect(rowProblem(row, { ...shared, opponentId: '', time: '' })).toBe('needs an opponent and a competition (or Friendly) and a start time')
  expect(rowProblem({ ...row, competitionId: 'friendly' }, shared)).toBeNull()
})
