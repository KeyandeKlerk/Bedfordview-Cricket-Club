import { describe, expect, it } from 'vitest'
import { allowedDismissals, wicketBallFields } from '../wicketBall'
import { bowlerRuns, computeStrikeAfterBall, countsAsBallFaced, isLegalDelivery, physicalRuns, totalBallRuns } from '../engine'
import { validateBall } from '../validators'
import type { BallEvent, InningsState, MatchConfig } from '../types'

const CONFIG: MatchConfig = { overs_per_innings: 20, free_hit_on_no_ball: true }

function ball(fields: Partial<BallEvent>): BallEvent {
  return {
    id: 'b', innings_id: 'i', match_id: 'm', sequence_number: 1, over_number: 0, ball_in_over: 0,
    batter_id: 'A', non_striker_id: 'B', bowler_id: 'bw', runs_off_bat: 0, extras_type: null, extras_runs: 0,
    is_boundary_four: false, is_boundary_six: false, dismissal_type: 'run_out', dismissed_player_id: 'A',
    fielder_id: 'f1', fielder_substitute_name: null, penalty_reason: null, penalty_to_fielding: false,
    commentary: null, created_at: '', ...fields,
  } as BallEvent
}

const freshState = {
  legalBalls: 0, wickets: 0, nextBallIsFreeHit: false,
} as unknown as InningsState

describe('allowedDismissals (mirrors private.validate_ball)', () => {
  it('legal delivery: every on-field dismissal', () => {
    const t = allowedDismissals('legal', false)
    expect(t).toEqual(expect.arrayContaining(['bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket']))
  })
  it('wide: run out, stumped, hit wicket, obstructing, handled ball (Laws; private.validate_ball)', () => {
    expect(allowedDismissals('wide', false).sort()).toEqual(['handled_ball', 'hit_wicket', 'obstructing_field', 'run_out', 'stumped'])
  })
  it('no-ball: run out, obstructing the field, handled the ball', () => {
    expect(allowedDismissals('no_ball', false).sort()).toEqual(['handled_ball', 'obstructing_field', 'run_out'])
  })
  it('a free hit allows what a no-ball allows', () => {
    const noBall = ['handled_ball', 'obstructing_field', 'run_out']
    expect(allowedDismissals('legal', true).sort()).toEqual(noBall)
    expect(allowedDismissals('wide', true).sort()).toEqual(noBall)
    expect(allowedDismissals('no_ball', true).sort()).toEqual(noBall)
  })
})

describe('wicketBallFields', () => {
  it('legal run out, 1 off the bat', () => {
    expect(wicketBallFields({ delivery: 'legal', dismissal: 'run_out', runs: 1, runsType: 'bat' }))
      .toEqual({ runs_off_bat: 1, extras_type: null, extras_runs: 0 })
  })
  it('legal run out, 2 byes', () => {
    expect(wicketBallFields({ delivery: 'legal', dismissal: 'run_out', runs: 2, runsType: 'bye' }))
      .toEqual({ runs_off_bat: 0, extras_type: 'bye', extras_runs: 2 })
  })
  it('legal run out, leg byes', () => {
    expect(wicketBallFields({ delivery: 'legal', dismissal: 'run_out', runs: 1, runsType: 'leg_bye' }))
      .toEqual({ runs_off_bat: 0, extras_type: 'leg_bye', extras_runs: 1 })
  })
  it('runs are ignored for dismissals other than run out', () => {
    expect(wicketBallFields({ delivery: 'legal', dismissal: 'caught', runs: 2, runsType: 'bat' }))
      .toEqual({ runs_off_bat: 0, extras_type: null, extras_runs: 0 })
    expect(wicketBallFields({ delivery: 'wide', dismissal: 'stumped', runs: 2, runsType: 'bat' }))
      .toEqual({ runs_off_bat: 0, extras_type: 'wide', extras_runs: 1 })
  })
  it('wide: the penalty plus the runs run; never off the bat', () => {
    expect(wicketBallFields({ delivery: 'wide', dismissal: 'run_out', runs: 2, runsType: 'bat' }))
      .toEqual({ runs_off_bat: 0, extras_type: 'wide', extras_runs: 3 })
  })
  it('no-ball: bat runs keep the 1-run penalty separate', () => {
    expect(wicketBallFields({ delivery: 'no_ball', dismissal: 'run_out', runs: 1, runsType: 'bat' }))
      .toEqual({ runs_off_bat: 1, extras_type: 'no_ball', extras_runs: 1, noball_runs_type: 'bat' })
  })
  it('no-ball: byes are extras (1 + runs), nothing to the batter', () => {
    expect(wicketBallFields({ delivery: 'no_ball', dismissal: 'run_out', runs: 2, runsType: 'bye' }))
      .toEqual({ runs_off_bat: 0, extras_type: 'no_ball', extras_runs: 3, noball_runs_type: 'bye' })
  })
  it('no-ball with no runs', () => {
    expect(wicketBallFields({ delivery: 'no_ball', dismissal: 'run_out', runs: 0, runsType: 'bye' }))
      .toEqual({ runs_off_bat: 0, extras_type: 'no_ball', extras_runs: 1, noball_runs_type: 'bat' })
  })
})

describe('built balls pass the client validator and keep engine parity', () => {
  const cases = [
    { delivery: 'legal', dismissal: 'run_out', runs: 1, runsType: 'bat' },
    { delivery: 'legal', dismissal: 'run_out', runs: 2, runsType: 'bye' },
    { delivery: 'wide', dismissal: 'run_out', runs: 2, runsType: 'bat' },
    { delivery: 'wide', dismissal: 'stumped', runs: 0, runsType: 'bat' },
    { delivery: 'no_ball', dismissal: 'run_out', runs: 1, runsType: 'bat' },
    { delivery: 'no_ball', dismissal: 'run_out', runs: 2, runsType: 'leg_bye' },
  ] as const
  for (const c of cases) {
    it(`${c.delivery} ${c.dismissal} ${c.runs} ${c.runsType}`, () => {
      const b = ball({ ...wicketBallFields(c), dismissal_type: c.dismissal })
      expect(validateBall(b, freshState, CONFIG)).toEqual({ valid: true })
    })
  }

  it('run out off a wide after 1 run: batters crossed, wicket is not a ball, bowler charged the wides', () => {
    const b = ball({ ...wicketBallFields({ delivery: 'wide', dismissal: 'run_out', runs: 1, runsType: 'bat' }) })
    expect(isLegalDelivery(b)).toBe(false)
    expect(countsAsBallFaced(b)).toBe(false)
    expect(totalBallRuns(b)).toBe(2)
    expect(bowlerRuns(b)).toBe(2)
    expect(physicalRuns(b)).toBe(1)
    expect(computeStrikeAfterBall(b, 0, 'A', 'B')).toEqual({ striker: 'B', nonStriker: 'A' })
  })
  it('run out off a no-ball, 2 leg byes: bowler charged only the no-ball', () => {
    const b = ball({ ...wicketBallFields({ delivery: 'no_ball', dismissal: 'run_out', runs: 2, runsType: 'leg_bye' }) })
    expect(bowlerRuns(b)).toBe(1)
    expect(totalBallRuns(b)).toBe(3)
    expect(computeStrikeAfterBall(b, 0, 'A', 'B')).toEqual({ striker: 'A', nonStriker: 'B' })
  })
})
