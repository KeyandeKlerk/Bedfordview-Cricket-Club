import { describe, expect, it } from 'vitest'
import { detectHatTricks } from '../milestones'
import type { BallEvent } from '../types'

let seq = 0
function b(bowler: string, o: Partial<BallEvent> = {}): BallEvent {
  return {
    id: `b${++seq}`, innings_id: 'i', match_id: 'm', sequence_number: seq, over_number: 0, ball_in_over: 0,
    batter_id: 'A', non_striker_id: 'B', bowler_id: bowler, runs_off_bat: 0, extras_type: null, extras_runs: 0,
    is_boundary_four: false, is_boundary_six: false, dismissal_type: null, dismissed_player_id: null,
    fielder_id: null, fielder_substitute_name: null, penalty_reason: null, penalty_to_fielding: false,
    commentary: null, created_at: '', ...o,
  }
}
const W = { dismissal_type: 'bowled' as const, dismissed_player_id: 'A' }

describe('detectHatTricks (P2-25)', () => {
  it('three wickets with consecutive deliveries', () => {
    expect(detectHatTricks([b('X'), b('X', W), b('X', W), b('X', W)])).toEqual(new Set(['X']))
  })
  it('three wickets by the same bowler with a dot ball in between is not a hat-trick', () => {
    expect(detectHatTricks([b('X', W), b('X', W), b('X'), b('X', W)]).size).toBe(0)
  })
  it('spans overs: the other bowler\'s over in between does not break it', () => {
    const balls = [b('X'), b('X'), b('X'), b('X'), b('X', W), b('X', W),
      ...Array.from({ length: 6 }, () => b('Y')), b('X', W)]
    expect(detectHatTricks(balls)).toEqual(new Set(['X']))
  })
  it('a run out does not count; a wide in between breaks it', () => {
    expect(detectHatTricks([b('X', W), b('X', W), b('X', { dismissal_type: 'run_out', dismissed_player_id: 'A', fielder_id: 'F' })]).size).toBe(0)
    expect(detectHatTricks([b('X', W), b('X', W), b('X', { extras_type: 'wide', extras_runs: 1 }), b('X', W)]).size).toBe(0)
  })
  it('a penalty or retirement in between is not a delivery and does not break it', () => {
    expect(detectHatTricks([b('X', W), b('X', { extras_type: 'penalty', extras_runs: 5 }), b('X', W),
      b('X', { dismissal_type: 'retired_hurt', dismissed_player_id: 'B' }), b('X', W)])).toEqual(new Set(['X']))
  })
  it('stumped off a wide is the bowler\'s wicket and part of the sequence', () => {
    expect(detectHatTricks([b('X', W), b('X', W), b('X', { extras_type: 'wide', extras_runs: 1, dismissal_type: 'stumped', dismissed_player_id: 'A', fielder_id: 'K' })]))
      .toEqual(new Set(['X']))
  })
})
