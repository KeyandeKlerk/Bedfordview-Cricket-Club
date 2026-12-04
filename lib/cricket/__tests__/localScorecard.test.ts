import { describe, it, expect } from 'vitest'
import { computeInningsState } from '../engine'
import { dismissalShortText, localScorecard } from '../localScorecard'
import type { BallEvent } from '../types'

const NAMES = new Map([
  ['nai', 'Naidoo'], ['pat', 'Patel'], ['kha', 'Khan'],
  ['jon', 'Jones'], ['bro', 'Brown'], ['smi', 'Smith'],
])
const name = (id: string) => NAMES.get(id) ?? id

let seq = 0
function ball(o: Partial<BallEvent> = {}): BallEvent {
  seq++
  return {
    id: `b${seq}`, innings_id: 'inn-1', match_id: 'm', sequence_number: seq, over_number: 0, ball_in_over: 0,
    batter_id: 'nai', non_striker_id: 'pat', bowler_id: 'jon', runs_off_bat: 0, extras_type: null, extras_runs: 0,
    is_boundary_four: false, is_boundary_six: false, dismissal_type: null, dismissed_player_id: null, fielder_id: null,
    fielder_substitute_name: null, penalty_reason: null, penalty_to_fielding: false, commentary: null, created_at: '',
    ...o,
  }
}

/** Jones 12 balls (a four), Brown a wide + 6 (a six), Jones: a single, Naidoo c Smith b Jones at 3.2, Khan 2 dots. */
function innings(): BallEvent[] {
  seq = 0
  return [
    ball({ runs_off_bat: 4, is_boundary_four: true }),
    ...Array.from({ length: 11 }, () => ball()),
    ball({ bowler_id: 'bro', extras_type: 'wide', extras_runs: 1 }),
    ball({ bowler_id: 'bro', runs_off_bat: 6, is_boundary_six: true }),
    ...Array.from({ length: 5 }, () => ball({ bowler_id: 'bro' })),
    ball({ runs_off_bat: 1 }),
    ball({ dismissal_type: 'caught', dismissed_player_id: 'nai', fielder_id: 'smi' }),
    ball({ batter_id: 'kha' }),
    ball({ batter_id: 'kha' }),
  ]
}

function card() {
  const balls = innings()
  const state = computeInningsState(balls, NAMES)
  return localScorecard(state, name, (b) => dismissalShortText(b, name), balls)
}

describe('localScorecard', () => {
  it('batting: how out, runs, balls and boundaries; not-out batters', () => {
    const c = card()
    expect(c.batting).toEqual([
      { name: 'Naidoo', howOut: 'c Smith b Jones', runs: 11, balls: 20, fours: 1, sixes: 1 },
      { name: 'Patel', howOut: 'not out', runs: 0, balls: 0, fours: 0, sixes: 0 },
      { name: 'Khan', howOut: 'not out', runs: 0, balls: 2, fours: 0, sixes: 0 },
    ])
  })

  it('bowling figures, with overs from legal balls', () => {
    expect(card().bowling).toEqual([
      { name: 'Jones', overs: '2.4', maidens: 1, runs: 5, wickets: 1 },
      { name: 'Brown', overs: '1.0', maidens: 0, runs: 7, wickets: 0 },
    ])
  })

  it('total, extras, fall of wickets and partnerships', () => {
    const c = card()
    expect(c.total).toBe('12/1 (3.4 ov)')
    expect(c.extras).toEqual({ wide: 1, no_ball: 0, bye: 0, leg_bye: 0, penalty: 0, total: 1 })
    expect(c.fow).toEqual(['1-12 (Naidoo, 3.2)'])
    expect(c.partnerships).toEqual(['12 (20b) Naidoo & Patel', '0* (2b) Khan & Patel'])
  })

  it('a bowler named only on a penalty is not in the bowling', () => {
    seq = 0
    const balls = [ball({ runs_off_bat: 1 }), ball({ bowler_id: 'bro', extras_type: 'penalty', extras_runs: 5, is_non_delivery: true })]
    const c = localScorecard(computeInningsState(balls, NAMES), name, (b) => dismissalShortText(b, name), balls)
    expect(c.bowling.map(b => b.name)).toEqual(['Jones'])
  })

  it('retired hurt shows the retirement, not "not out"', () => {
    seq = 0
    const balls = [ball(), ball({ dismissal_type: 'retired_hurt', dismissed_player_id: 'nai', is_non_delivery: true })]
    const c = localScorecard(computeInningsState(balls, NAMES), name, (b) => dismissalShortText(b, name), balls)
    expect(c.batting[0].howOut).toBe('retired hurt')
    expect(c.fow).toEqual([])
  })
})

describe('dismissalShortText', () => {
  const d = (o: Partial<BallEvent>) => dismissalShortText(ball({ dismissed_player_id: 'nai', ...o }), name)
  it('matches the batting_scorecard view wording', () => {
    expect(d({ dismissal_type: 'bowled' })).toBe('b Jones')
    expect(d({ dismissal_type: 'caught', fielder_id: 'jon' })).toBe('c & b Jones')
    expect(d({ dismissal_type: 'lbw' })).toBe('lbw b Jones')
    expect(d({ dismissal_type: 'stumped', fielder_id: 'smi' })).toBe('st Smith b Jones')
    expect(d({ dismissal_type: 'hit_wicket' })).toBe('hit wicket b Jones')
    expect(d({ dismissal_type: 'run_out', fielder_id: 'smi', fielder2_id: 'bro' })).toBe('run out (Smith/Brown)')
    expect(d({ dismissal_type: 'timed_out' })).toBe('timed out')
  })
  it('names a substitute fielder the scorer typed', () => {
    expect(d({ dismissal_type: 'caught', fielder_substitute_name: 'Mo' })).toBe('c sub (Mo) b Jones')
    expect(d({ dismissal_type: 'caught' })).toBe('c sub b Jones')
  })
})
