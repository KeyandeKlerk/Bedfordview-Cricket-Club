import type { BallEvent, ExtrasType } from '@/lib/cricket/types'
import { totalBallRuns } from '@/lib/cricket/engine'

/** An extra the scorer armed on the pad (redesign §6.3): the next run tap records it together with the runs. */
export type ArmedExtra = Exclude<ExtrasType, 'penalty'>
/** With No ball armed: what the runs were. */
export type NoBallRuns = 'bat' | 'bye' | 'leg_bye'

export type ExtraBall = { type: ArmedExtra; extrasRuns: number; batRuns: number; noballRunsType?: NoBallRuns }

/**
 * The ball an armed extra plus a run tap makes, in the same shape the old extras sheet produced:
 * Wide + n = n + 1 wides; No ball + n = the no-ball plus n off the bat (or 1 + n extras when they were byes / leg byes);
 * Bye / Leg bye + n = n extras (never 0: a bye with no run is a dot).
 */
export function combineArmed(type: ArmedExtra, runs: number, noballRuns: NoBallRuns = 'bat'): ExtraBall | null {
  if (!Number.isInteger(runs) || runs < 0) return null
  if (type === 'wide') return { type, extrasRuns: 1 + runs, batRuns: 0 }
  if (type === 'no_ball') return noballRuns === 'bat'
    ? { type, extrasRuns: 1, batRuns: runs, noballRunsType: 'bat' }
    : { type, extrasRuns: 1 + runs, batRuns: 0, noballRunsType: noballRuns }
  return runs === 0 ? null : { type, extrasRuns: runs, batRuns: 0 }
}

export const ARMED_LABEL: Record<ArmedExtra, string> = { wide: 'Wide', no_ball: 'No ball', bye: 'Bye', leg_bye: 'Leg bye' }

/** A run key's label while an extra is armed: "+2" for wides and no-balls, "ran 2" for byes. */
export function armedKeyLabel(type: ArmedExtra, runs: number): string {
  return type === 'wide' || type === 'no_ball' ? `+${runs}` : `ran ${runs}`
}

/** What undoing this ball takes back, for the Undo button ("4 runs", "wide", "wicket"). */
export function undoPhrase(ball: BallEvent): string {
  if (ball.dismissal_type) return 'wicket'
  switch (ball.extras_type) {
    case 'wide': return ball.extras_runs > 1 ? `${ball.extras_runs} wides` : 'wide'
    case 'no_ball': return 'no ball'
    case 'bye': return ball.extras_runs > 1 ? `${ball.extras_runs} byes` : 'bye'
    case 'leg_bye': return ball.extras_runs > 1 ? `${ball.extras_runs} leg byes` : 'leg bye'
    case 'penalty': return 'penalty runs'
  }
  const runs = totalBallRuns(ball)
  return runs === 0 ? 'dot ball' : `${runs} run${runs === 1 ? '' : 's'}`
}
