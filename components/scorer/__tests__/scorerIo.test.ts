import { describe, expect, it } from 'vitest'
import { toScorerPlayer, xiFor } from '../scorerIo'
import type { ScorerMatchPlayer } from '@/lib/db/scoring'

const row = (o: Partial<ScorerMatchPlayer>): ScorerMatchPlayer => ({
  id: 'mp1', match_id: 'm1', side: 'away', player_id: null, opposition_player_id: 'op1', display_name: 'Faf du Plessis',
  batting_order: 1, actual_batting_position: null, is_captain: true, is_keeper: true, is_substitute: false,
  name: 'Faf du Plessis', opposition_first_name: 'Faf', opposition_last_name: 'du Plessis', ...o,
})

describe('scorerIo opposition names', () => {
  it('a saved opposition row keeps its list id, first name and surname', () => {
    const p = toScorerPlayer(row({}))
    expect([p.opposition_player_id, p.opposition_first_name, p.opposition_last_name]).toEqual(['op1', 'Faf', 'du Plessis'])
  })

  it('amending a saved XI sends the exact first name and surname with the id', () => {
    const [entry] = xiFor([toScorerPlayer(row({}))], 'away') as Record<string, unknown>[]
    expect(entry).toEqual(expect.objectContaining({ first_name: 'Faf', last_name: 'du Plessis', opposition_player_id: 'op1' }))
    expect(entry).not.toHaveProperty('name')
  })
})

describe('scorerIo 12th man', () => {
  it('a substitute is sent flagged, with no batting order; a regular player carries no flag', () => {
    const players = [toScorerPlayer(row({})), toScorerPlayer(row({ id: 'mp2', opposition_player_id: 'op2', batting_order: null, is_captain: false, is_keeper: false, is_substitute: true, opposition_first_name: 'Cal', opposition_last_name: 'Moe' }))]
    const [regular, sub] = xiFor(players, 'away') as Record<string, unknown>[]
    expect(regular).not.toHaveProperty('is_substitute')
    expect(sub).toEqual(expect.objectContaining({ is_substitute: true, first_name: 'Cal' }))
    expect(sub).not.toHaveProperty('batting_order')
  })
})
