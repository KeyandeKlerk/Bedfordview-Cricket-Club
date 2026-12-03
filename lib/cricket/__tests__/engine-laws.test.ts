import { describe, expect, it } from 'vitest'
import { computeInningsState, computeStrikeAfterBall, recomputeBatterSequence } from '../engine'
import type { BallEvent } from '../types'

let seq = 0
function b(o: Partial<BallEvent> = {}): BallEvent {
  return {
    id: `b${++seq}`, innings_id: 'i', match_id: 'm', sequence_number: seq, over_number: 0, ball_in_over: 0,
    batter_id: 'A', non_striker_id: 'B', bowler_id: 'X', runs_off_bat: 0, extras_type: null, extras_runs: 0,
    is_boundary_four: false, is_boundary_six: false, dismissal_type: null, dismissed_player_id: null,
    fielder_id: null, fielder_substitute_name: null, penalty_reason: null, penalty_to_fielding: false,
    commentary: null, created_at: '', ...o,
  }
}
const NAMES = new Map([['A', 'A'], ['B', 'B'], ['C', 'C'], ['X', 'X'], ['Y', 'Y']])

describe('strike rotation (P2-2)', () => {
  it('a wide as the first delivery of an over does not trigger the end-of-over swap', () => {
    // 6 legal balls already bowled; the wide does not change the count.
    expect(computeStrikeAfterBall(b({ extras_type: 'wide', extras_runs: 1 }), 6, 'A', 'B')).toEqual({ striker: 'A', nonStriker: 'B' })
  })
  it('a no-ball as the first delivery of an over does not trigger the end-of-over swap', () => {
    expect(computeStrikeAfterBall(b({ extras_type: 'no_ball', extras_runs: 1 }), 6, 'A', 'B')).toEqual({ striker: 'A', nonStriker: 'B' })
  })
  it('the sixth legal ball still swaps at the end of the over', () => {
    expect(computeStrikeAfterBall(b(), 6, 'A', 'B')).toEqual({ striker: 'B', nonStriker: 'A' })
  })
  it('a wide with one run taken crosses (physical run), not the penalty run', () => {
    expect(computeStrikeAfterBall(b({ extras_type: 'wide', extras_runs: 2 }), 3, 'A', 'B')).toEqual({ striker: 'B', nonStriker: 'A' })
  })
  it('no-ball + 1 bye crosses; no-ball + 2 byes does not (P2-22)', () => {
    expect(computeStrikeAfterBall(b({ extras_type: 'no_ball', extras_runs: 2, noball_runs_type: 'bye' }), 3, 'A', 'B'))
      .toEqual({ striker: 'B', nonStriker: 'A' })
    expect(computeStrikeAfterBall(b({ extras_type: 'no_ball', extras_runs: 3, noball_runs_type: 'bye' }), 3, 'A', 'B'))
      .toEqual({ striker: 'A', nonStriker: 'B' })
  })
  it('penalty runs never cause a crossing (P2-3)', () => {
    expect(computeStrikeAfterBall(b({ extras_type: 'penalty', extras_runs: 5 }), 3, 'A', 'B')).toEqual({ striker: 'A', nonStriker: 'B' })
  })
  it('a wide after six legal balls in an innings state leaves the original strike for the new over', () => {
    const balls = [...Array.from({ length: 6 }, () => b()), b({ extras_type: 'wide', extras_runs: 1, batter_id: 'B', non_striker_id: 'A' })]
    const st = computeInningsState(balls, NAMES)
    expect(st.currentStrikerId).toBe('B')
    expect(st.legalBalls).toBe(6)
  })
})

describe('penalty and other non-deliveries (P2-3)', () => {
  it('penalty runs add to the total but are not a ball, not faced, not the bowler\'s', () => {
    const st = computeInningsState([b({ runs_off_bat: 1 }), b({ batter_id: 'B', non_striker_id: 'A', extras_type: 'penalty', extras_runs: 5 })], NAMES)
    expect(st.totalRuns).toBe(6)
    expect(st.legalBalls).toBe(1)
    expect(st.batterStats.B.balls).toBe(0)
    expect(st.bowlerStats.X.runs).toBe(1)
    expect(st.bowlerStats.X.legalBalls).toBe(1)
    expect(st.extras.penalty).toBe(5)
    expect(st.currentStrikerId).toBe('B') // no crossing on the penalty
  })
  it('retired hurt is not a ball, not faced and not a wicket', () => {
    const st = computeInningsState([b(), b({ dismissal_type: 'retired_hurt', dismissed_player_id: 'A' })], NAMES)
    expect(st.legalBalls).toBe(1)
    expect(st.batterStats.A.balls).toBe(1)
    expect(st.wickets).toBe(0)
    expect(st.batterStats.A.isOut).toBe(false)
  })
  it('retired out is a team wicket but not a ball', () => {
    const st = computeInningsState([b(), b({ dismissal_type: 'retired_out', dismissed_player_id: 'A' })], NAMES)
    expect(st.legalBalls).toBe(1)
    expect(st.wickets).toBe(1)
    expect(st.bowlerStats.X.wickets).toBe(0)
  })
})

describe('no-ball with byes (P2-22)', () => {
  it('batter faces it but scores nothing; only the 1-run no-ball is the bowler\'s', () => {
    const st = computeInningsState([b({ extras_type: 'no_ball', extras_runs: 3, noball_runs_type: 'bye' })], NAMES)
    expect(st.totalRuns).toBe(3)
    expect(st.legalBalls).toBe(0)
    expect(st.batterStats.A.balls).toBe(1)
    expect(st.batterStats.A.runs).toBe(0)
    expect(st.bowlerStats.X.runs).toBe(1)
  })
})

describe('maidens follow the Laws (P2-36)', () => {
  it('an over with leg-byes only is a maiden; a wide spoils it', () => {
    const lb = Array.from({ length: 6 }, (_, i) => b({ extras_type: i === 2 ? 'leg_bye' : null, extras_runs: i === 2 ? 4 : 0 }))
    expect(computeInningsState(lb, NAMES).bowlerStats.X.maidens).toBe(1)
    const wd = [b({ extras_type: 'wide', extras_runs: 1 }), ...Array.from({ length: 6 }, () => b())]
    expect(computeInningsState(wd, NAMES).bowlerStats.X.maidens).toBe(0)
  })
})

describe('overs are derived from legal deliveries, not the stored over_number', () => {
  it('queued balls (over_number placeholder 0) still split into overs', () => {
    const balls = [...Array.from({ length: 6 }, () => b()), b({ extras_type: 'wide', extras_runs: 1 }), b({ runs_off_bat: 2 })]
    const st = computeInningsState(balls, NAMES)
    expect(st.completedOvers).toHaveLength(1)
    expect(st.completedOvers[0]).toHaveLength(6)
    expect(st.currentOverBalls.map((x) => x.id)).toEqual([balls[6].id, balls[7].id])
    expect(st.currentOverLegalBalls).toBe(1)
  })
  it('a wide straight after the sixth ball belongs to the next over', () => {
    const balls = [...Array.from({ length: 6 }, () => b()), b({ extras_type: 'wide', extras_runs: 1, bowler_id: 'Y' })]
    const st = computeInningsState(balls, NAMES)
    expect(st.currentOverBalls).toHaveLength(1)
    expect(st.bowlerStats.X.maidens).toBe(1)
  })
})

describe('recomputeBatterSequence uses the same rules', () => {
  it('correcting a ball before a first-ball wide of the next over does not double-swap', () => {
    const balls = [...Array.from({ length: 5 }, () => b()), b({ runs_off_bat: 1 }), b({ extras_type: 'wide', extras_runs: 1 })]
    // ball 6 corrected from 1 run to 0: A keeps strike through the over end swap → B faces the wide.
    balls[5] = { ...balls[5], runs_off_bat: 0 }
    const { updates, conflict } = recomputeBatterSequence(balls, 5)
    expect(updates).toEqual([{ id: balls[6].id, batter_id: 'B', non_striker_id: 'A' }])
    expect(conflict).toBeNull()
  })
})

describe('correction cascade carries replacements (P2-8)', () => {
  it('the incoming batter takes the dismissed batter\'s slot; the dismissed batter never comes back', () => {
    // Stored: b1 A hits 1 · b2 B faces, A run out at the bowler's end → C comes in · b3 B faces, C non-striker.
    const balls = [
      b({ runs_off_bat: 1 }),
      b({ batter_id: 'B', non_striker_id: 'A', dismissal_type: 'run_out', dismissed_player_id: 'A', fielder_id: 'F' }),
      b({ batter_id: 'B', non_striker_id: 'C' }),
    ]
    // Correct b1 to a dot: A keeps strike for b2. A is the one run out (either end is fine), C replaces A.
    balls[0] = { ...balls[0], runs_off_bat: 0 }
    const { updates, conflict } = recomputeBatterSequence(balls, 0)
    expect(conflict).toBeNull()
    expect(updates).toEqual([
      { id: balls[1].id, batter_id: 'A', non_striker_id: 'B' },
      { id: balls[2].id, batter_id: 'C', non_striker_id: 'B' },
    ])
    // A is out after b2: never in a later slot.
    expect(updates.slice(1).some(u => u.batter_id === 'A' || u.non_striker_id === 'A')).toBe(false)
  })

  it('stops with a conflict when a striker-only dismissal would fall on the non-striker', () => {
    // b1 A hits 1 · b2 B bowled · b3 C (new) faces. Correcting b1 to a dot puts A on strike for b2, but B is
    // recorded as bowled — the scorer must correct b2 as well.
    const balls = [
      b({ runs_off_bat: 1 }),
      b({ batter_id: 'B', non_striker_id: 'A', dismissal_type: 'bowled', dismissed_player_id: 'B' }),
      b({ batter_id: 'C', non_striker_id: 'A' }),
    ]
    balls[0] = { ...balls[0], runs_off_bat: 0 }
    const { updates, conflict } = recomputeBatterSequence(balls, 0)
    expect(updates).toEqual([])
    expect(conflict).toEqual({ ballId: balls[1].id, reason: expect.stringMatching(/bowled/) })
  })

  it('last man stands: the lone batter keeps strike, the partner stays the placeholder', () => {
    const balls = [
      b({ runs_off_bat: 1 }),
      b({ batter_id: 'B', non_striker_id: 'A', dismissal_type: 'run_out', dismissed_player_id: 'A', fielder_id: 'F' }),
      b({ batter_id: 'B', non_striker_id: 'A', runs_off_bat: 1 }),  // lone batter B, A is the placeholder
      b({ batter_id: 'B', non_striker_id: 'A' }),
    ]
    balls[0] = { ...balls[0], runs_off_bat: 0 }
    const { updates, conflict } = recomputeBatterSequence(balls, 0)
    expect(conflict).toBeNull()
    expect(updates[0]).toEqual({ id: balls[1].id, batter_id: 'A', non_striker_id: 'B' })
    // After A is out with no one to come in, B bats alone with A as the placeholder: no further changes.
    expect(updates).toHaveLength(1)
  })
})

describe('bonus (awarded penalty) runs count for the innings (P2-23)', () => {
  it('are in the total and the penalty extras from the start, and reach the target', () => {
    const st = computeInningsState([b({ runs_off_bat: 4 })], NAMES, { bonusRuns: 5 })
    expect(st.totalRuns).toBe(9)
    expect(st.extras.penalty).toBe(5)
    expect(st.extras.total).toBe(5)
    expect(st.fallOfWickets).toEqual([])
  })
  it('apply before the first ball too', () => {
    expect(computeInningsState([], NAMES, { bonusRuns: 5 }).totalRuns).toBe(5)
  })
})
