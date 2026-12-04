import type { InningsState } from './types'

/** The innings' top score, "Name 44* (39)" (* = not out); a tie goes to the one who faced fewer balls. */
export function topScore(state: Pick<InningsState, 'batterStats'>, name: (id: string) => string): string | null {
  const best = Object.values(state.batterStats)
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
  return best ? `${name(best.matchPlayerId)} ${best.runs}${best.isOut ? '' : '*'} (${best.balls})` : null
}

/** The innings' best bowling, "Name 3-38": most wickets, then fewest runs. */
export function bestBowling(state: Pick<InningsState, 'bowlerStats'>, name: (id: string) => string): string | null {
  const best = Object.values(state.bowlerStats)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
  return best ? `${name(best.matchPlayerId)} ${best.wickets}-${best.runs}` : null
}

/** "14 (w 8, nb 3, lb 3)": the total, then each kind given. */
export function extrasText(e: InningsState['extras']): string {
  const parts = ([['w', e.wide], ['nb', e.no_ball], ['b', e.bye], ['lb', e.leg_bye], ['pen', e.penalty]] as const)
    .filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`)
  return parts.length ? `${e.total} (${parts.join(', ')})` : String(e.total)
}

/**
 * The result as the scorer's screen sees it, before complete_match publishes the server's: the chase reached the
 * target (won by the wickets in hand), fell one short (tie), or fell further short (won by the runs short).
 */
export function provisionalResult(o: {
  target: number; runs: number; wickets: number; allOut: number; chasingName: string; defendingName: string
}): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
  if (o.runs >= o.target) return `${o.chasingName} won by ${plural(Math.max(0, o.allOut - o.wickets), 'wicket')}`
  if (o.runs === o.target - 1) return 'Match tied'
  return `${o.defendingName} won by ${plural(o.target - 1 - o.runs, 'run')}`
}
