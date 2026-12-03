import type { BallEvent, DismissalType } from './types'

/** What was bowled when the wicket fell. */
export type WicketDelivery = 'legal' | 'wide' | 'no_ball'
/** Who the completed runs belong to. */
export type WicketRunsType = 'bat' | 'bye' | 'leg_bye'

/** Dismissals the scorer can record on a normal delivery (retirements / timed out are non-deliveries). */
const LEGAL_DISMISSALS: readonly DismissalType[] = [
  'bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket', 'handled_ball', 'obstructing_field',
]
// Mirrors private.validate_ball (wide_dismissal / no_ball_dismissal) and the ball_events check constraints.
const WIDE_DISMISSALS: readonly DismissalType[] = ['run_out', 'stumped', 'hit_wicket', 'obstructing_field', 'handled_ball']
const NO_BALL_DISMISSALS: readonly DismissalType[] = ['run_out', 'obstructing_field', 'handled_ball']

/** Dismissals that are possible off this delivery (before the per-batter timed_out rule). */
export function allowedDismissals(delivery: WicketDelivery, freeHit: boolean): DismissalType[] {
  // A free hit allows what a no-ball allows (private.validate_ball free_hit_dismissal uses no_ball_outs).
  if (freeHit) return delivery === 'wide' ? WIDE_DISMISSALS.filter((d) => NO_BALL_DISMISSALS.includes(d)) : [...NO_BALL_DISMISSALS]
  const base = delivery === 'wide' ? WIDE_DISMISSALS : delivery === 'no_ball' ? NO_BALL_DISMISSALS : LEGAL_DISMISSALS
  return [...base]
}

/**
 * The ball columns for a wicket: the delivery's extras and the runs completed before a run out.
 * Runs only count for a run out (any other dismissal ends the ball before the batters can score).
 *  - wide: extras_runs = 1 + runs run (all extras, never off the bat)
 *  - no-ball: 1 penalty + bat runs, or 1 + byes / leg-byes (noball_runs_type says which)
 *  - legal: bat runs, or byes / leg-byes as extras
 */
export function wicketBallFields(args: {
  delivery: WicketDelivery
  dismissal: DismissalType
  runs: number
  runsType: WicketRunsType
}): Pick<BallEvent, 'runs_off_bat' | 'extras_type' | 'extras_runs'> & { noball_runs_type?: 'bat' | 'bye' | 'leg_bye' } {
  const runs = args.dismissal === 'run_out' ? Math.max(0, Math.floor(args.runs)) : 0
  if (args.delivery === 'wide') return { runs_off_bat: 0, extras_type: 'wide', extras_runs: 1 + runs }
  if (args.delivery === 'no_ball') {
    if (runs === 0 || args.runsType === 'bat') {
      return { runs_off_bat: runs, extras_type: 'no_ball', extras_runs: 1, noball_runs_type: 'bat' }
    }
    return { runs_off_bat: 0, extras_type: 'no_ball', extras_runs: 1 + runs, noball_runs_type: args.runsType }
  }
  if (runs === 0) return { runs_off_bat: 0, extras_type: null, extras_runs: 0 }
  if (args.runsType === 'bat') return { runs_off_bat: runs, extras_type: null, extras_runs: 0 }
  return { runs_off_bat: 0, extras_type: args.runsType, extras_runs: runs }
}
