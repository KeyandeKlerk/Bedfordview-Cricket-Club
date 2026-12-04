import { isNonDelivery, isTeamWicket } from './engine'
import { computePartnerships } from './partnerships'
import type { BallEvent, InningsState } from './types'

/** One innings' scorecard as the scorer shows it, built on the device from the ball log (no server read). */
export type LocalInningsCard = {
  batting: { name: string; howOut: string; runs: number; balls: number; fours: number; sixes: number }[]
  bowling: { name: string; overs: string; maidens: number; runs: number; wickets: number }[]
  extras: InningsState['extras']
  total: string
  fow: string[]
  partnerships: string[]
}

/**
 * Short how-out text ("c Smith b Jones"), worded like the batting_scorecard view. The scorer may see a substitute
 * fielder's typed name, so it is shown as "sub (Name)" where the public view says "sub".
 */
export function dismissalShortText(b: BallEvent, playerName: (id: string) => string): string {
  const bowler = playerName(b.bowler_id)
  const fielder = (id: string | null | undefined, sub: string | null | undefined) =>
    id ? playerName(id) : sub ? `sub (${sub})` : 'sub'
  const f1 = fielder(b.fielder_id, b.fielder_substitute_name)
  switch (b.dismissal_type) {
    case 'bowled': return `b ${bowler}`
    case 'caught': return b.fielder_id && b.fielder_id === b.bowler_id ? `c & b ${bowler}` : `c ${f1} b ${bowler}`
    case 'lbw': return `lbw b ${bowler}`
    case 'stumped': return `st ${f1} b ${bowler}`
    case 'hit_wicket': return `hit wicket b ${bowler}`
    case 'run_out': {
      const f2 = b.fielder2_id || b.fielder2_substitute_name ? `/${fielder(b.fielder2_id, b.fielder2_substitute_name)}` : ''
      return `run out (${f1}${f2})`
    }
    case 'handled_ball': return 'handled the ball'
    case 'obstructing_field': return 'obstructing the field'
    case 'timed_out': return 'timed out'
    case 'retired_hurt': return 'retired hurt'
    case 'retired_out': return 'retired out'
    default: return 'out'
  }
}

/**
 * The scorecard of one innings from its computed state and ball log: batting in order of arrival (with how out),
 * bowlers who delivered a ball, extras, total, fall of wickets ("1-12 (Naidoo, 3.2)") and partnerships.
 */
export function localScorecard(
  state: InningsState,
  playerName: (id: string) => string,
  dismissalText: (b: BallEvent) => string,
  balls: BallEvent[],
): LocalInningsCard {
  // The dismissal that stands for each batter: a team wicket wins over an earlier retirement (as in the view).
  const outBall = new Map<string, BallEvent>()
  for (const b of balls) {
    if (!b.dismissal_type || !b.dismissed_player_id) continue
    const prev = outBall.get(b.dismissed_player_id)
    if (!prev || isTeamWicket(b.dismissal_type) || !isTeamWicket(prev.dismissal_type)) outBall.set(b.dismissed_player_id, b)
  }

  const batting = Object.values(state.batterStats).map(s => {
    const out = outBall.get(s.matchPlayerId)
    return {
      name: playerName(s.matchPlayerId),
      howOut: out ? dismissalText(out) : 'not out',
      runs: s.runs, balls: s.balls, fours: s.fours, sixes: s.sixes,
    }
  })

  const delivered = new Set(balls.filter(b => !isNonDelivery(b)).map(b => b.bowler_id))
  const bowling = Object.values(state.bowlerStats)
    .filter(s => delivered.has(s.matchPlayerId))
    .map(s => ({
      name: playerName(s.matchPlayerId),
      overs: s.overs,
      maidens: s.maidens, runs: s.runs, wickets: s.wickets,
    }))

  const names = new Map<string, string>()
  for (const b of balls) for (const id of [b.batter_id, b.non_striker_id]) names.set(id, playerName(id))
  const partnerships = computePartnerships(balls, names).map(p =>
    `${p.runs}${p.wicket === 0 ? '*' : ''} (${p.balls}b) ${p.batter1} & ${p.batter2}`)

  return {
    batting,
    bowling,
    extras: state.extras,
    total: `${state.totalRuns}/${state.wickets} (${state.oversDisplay} ov)`,
    fow: state.fallOfWickets.map(f => `${f.wicketNumber}-${f.runs} (${playerName(f.matchPlayerId)}, ${f.over})`),
    partnerships,
  }
}
