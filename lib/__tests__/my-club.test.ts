import { describe, expect, it } from 'vitest'
import { availabilityTodos, selectionState, selectionTodos, type TodoMatch } from '../my-club'

const w = { id: 'w1', title: 'Weekend 1', deadline: '2030-01-03T10:00:00Z', team_ids: null }
const m = (id: string, team = 't1'): TodoMatch => ({ id, match_date: '2030-01-05T08:00:00Z', team: { id: team, name: team === 't1' ? 'Firsts' : 'Seconds' }, opponent: { canonical_name: 'Riverside' } })
const me = new Map<string, string | null>([['p1', null]])

describe('availabilityTodos', () => {
  it('asks once per request without matches', () => {
    const t = availabilityTodos({ window: w, matches: [], people: me, answers: [], squads: [] })
    expect(t).toHaveLength(1)
    expect(t[0]).toMatchObject({ matchId: null, title: 'Weekend 1', forName: null })
  })
  it('asks per match; a per-match or whole answer clears it', () => {
    const matches = [m('a'), m('b')]
    expect(availabilityTodos({ window: w, matches, people: me, answers: [], squads: [] }).map((t) => t.matchId)).toEqual(['a', 'b'])
    expect(availabilityTodos({ window: w, matches, people: me, answers: [{ player_id: 'p1', match_id: 'a', status: 'available' }], squads: [] }).map((t) => t.matchId)).toEqual(['b'])
    expect(availabilityTodos({ window: w, matches, people: me, answers: [{ player_id: 'p1', match_id: null, status: 'available' }], squads: [] })).toEqual([])
  })
  it('a request to some teams asks only about the player’s own team, and names the child', () => {
    const t = availabilityTodos({
      window: { ...w, team_ids: ['t1', 't2'] }, matches: [m('a', 't1'), m('b', 't2')],
      people: new Map([['kid', 'Jamie']]), answers: [], squads: [{ player_id: 'kid', team_id: 't2' }],
    })
    expect(t.map((x) => [x.matchId, x.forName, x.title])).toEqual([['b', 'Jamie', 'Seconds vs Riverside']])
  })
})

describe('selection', () => {
  const sel = (o: object) => ({ match_id: 'a', player_id: 'p1', announced_at: '2030-01-01', confirmed_at: null, withdrawn_at: null, ...o })
  it('asks to confirm an announced, unconfirmed pick for a match still to come', () => {
    const matches = new Map([['a', m('a')]])
    expect(selectionTodos([sel({})], matches, me)).toHaveLength(1)
    expect(selectionTodos([sel({ confirmed_at: '2030-01-02' })], matches, me)).toHaveLength(0)
    expect(selectionTodos([sel({ withdrawn_at: '2030-01-02' })], matches, me)).toHaveLength(0)
    expect(selectionTodos([sel({ announced_at: null })], matches, me)).toHaveLength(0)
    expect(selectionTodos([sel({})], new Map(), me)).toHaveLength(0)
  })
  it('states', () => {
    expect(selectionState(0, undefined)).toBe('not_announced')
    expect(selectionState(11, undefined)).toBe('not_selected')
    expect(selectionState(11, sel({}))).toBe('selected')
    expect(selectionState(11, sel({ withdrawn_at: 'x' }))).toBe('not_selected')
  })
})
