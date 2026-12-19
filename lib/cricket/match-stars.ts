// "Stars of the match" on a finished match's Summary tab (redesign §5.3). Pure; unit-tested.
type Bat = { player_name: string | null; runs: number | null; balls_faced: number | null; not_out: boolean | null }
type Bowl = { player_name: string | null; wickets: number | null; runs_conceded: number | null }
type Pair = { runs: number; balls: number; batter1: string; batter2: string }

export type MatchStars = {
  topBat: { name: string; runs: number; balls: number; notOut: boolean } | null
  bestBowl: { name: string; wickets: number; runs: number } | null
  topPartnership: { batter1: string; batter2: string; runs: number; balls: number } | null
}

/** Top score (more runs, then fewer balls), best bowling (more wickets, then fewer runs) and top partnership, across both innings. */
export function matchStars(innings: { batting: Bat[]; bowling: Bowl[]; partnerships: Pair[] }[]): MatchStars {
  let topBat: MatchStars['topBat'] = null
  let bestBowl: MatchStars['bestBowl'] = null
  let topPartnership: MatchStars['topPartnership'] = null
  for (const inn of innings) {
    for (const b of inn.batting) {
      const runs = b.runs ?? 0, balls = b.balls_faced ?? 0
      if (!b.player_name || (runs === 0 && balls === 0)) continue
      if (!topBat || runs > topBat.runs || (runs === topBat.runs && balls < topBat.balls)) topBat = { name: b.player_name, runs, balls, notOut: !!b.not_out }
    }
    for (const b of inn.bowling) {
      const wickets = b.wickets ?? 0, runs = b.runs_conceded ?? 0
      if (!b.player_name) continue
      if (!bestBowl || wickets > bestBowl.wickets || (wickets === bestBowl.wickets && runs < bestBowl.runs)) bestBowl = { name: b.player_name, wickets, runs }
    }
    for (const p of inn.partnerships) {
      if (p.runs > 0 && (!topPartnership || p.runs > topPartnership.runs)) topPartnership = { batter1: p.batter1, batter2: p.batter2, runs: p.runs, balls: p.balls }
    }
  }
  return { topBat, bestBowl, topPartnership }
}
