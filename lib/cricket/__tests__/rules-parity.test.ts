import { describe, expect, it } from 'vitest'
import fixtures from '@/supabase/tests/fixtures/cricket_rules.json'
import {
  bowlerRuns, breaksMaiden, countsAsBallFaced, isBowlerWicket, isLegalDelivery, isTeamWicket,
} from '../engine'
import type { BallEvent, DismissalType, ExtrasType } from '../types'

/**
 * The engine's per-ball rules must agree with the server's rule functions (private.is_legal_delivery,
 * counts_as_ball_faced, is_team_wicket, is_bowler_wicket, bowler_runs, breaks_maiden). The same fixture
 * drives supabase/tests/database/040_cricket_rules.test.sql.
 */
type Fixture = {
  name: string
  extras_type: string | null
  is_non_delivery: boolean
  dismissal_type: string | null
  runs_off_bat: number
  extras_runs: number
  noball_runs_type: string | null
  expect: {
    legal: boolean; ball_faced: boolean; team_wicket: boolean; bowler_wicket: boolean
    bowler_runs: number; breaks_maiden: boolean
  }
}

function ballFrom(f: Fixture, withNonDeliveryFlag: boolean): BallEvent {
  return {
    id: f.name, innings_id: 'i', match_id: 'm', sequence_number: 1, over_number: 0, ball_in_over: 1,
    batter_id: 'b1', non_striker_id: 'b2', bowler_id: 'bw',
    runs_off_bat: f.runs_off_bat, extras_type: f.extras_type as ExtrasType | null, extras_runs: f.extras_runs,
    noball_runs_type: f.noball_runs_type as BallEvent['noball_runs_type'],
    ...(withNonDeliveryFlag ? { is_non_delivery: f.is_non_delivery } : {}),
    is_boundary_four: false, is_boundary_six: false,
    dismissal_type: f.dismissal_type as DismissalType | null, dismissed_player_id: f.dismissal_type ? 'b1' : null,
    fielder_id: null, fielder_substitute_name: null, penalty_reason: null, penalty_to_fielding: false,
    commentary: null, created_at: '',
  }
}

describe('engine rules match the server rule functions (cricket_rules.json)', () => {
  for (const f of fixtures as Fixture[]) {
    // Server rows carry is_non_delivery; a ball still being built on the client may not — both must agree.
    for (const flagged of [true, false]) {
      it(`${f.name}${flagged ? '' : ' (is_non_delivery derived)'}`, () => {
        const b = ballFrom(f, flagged)
        expect({
          legal: isLegalDelivery(b),
          ball_faced: countsAsBallFaced(b),
          team_wicket: isTeamWicket(b.dismissal_type),
          bowler_wicket: isBowlerWicket(b.dismissal_type),
          bowler_runs: bowlerRuns(b),
          breaks_maiden: breaksMaiden(b),
        }).toEqual(f.expect)
      })
    }
  }
})
