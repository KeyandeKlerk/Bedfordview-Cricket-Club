// The match page header (redesign §5.3): pure helpers, unit-tested.
type Side = 'home' | 'away'
type State = { batting_side: Side | null; total_runs: number | null; wickets: number | null; legal_balls: number | null; innings_number: number }

/** "61/2 (6.4 ov)"; all out (10) still reads "/10". */
export function inningsScore(runs: number, wickets: number, balls: number): string {
  return `${runs}/${wickets} (${Math.floor(balls / 6)}.${balls % 6} ov)`
}

/** Each side's innings, in order, joined with " & " (a two-innings match); null for a side yet to bat. */
export function sideScores(states: State[], ourSide: Side, byHand?: { ours: string | null; theirs: string | null }): Record<Side, string | null> {
  const theirSide: Side = ourSide === 'home' ? 'away' : 'home'
  if (byHand && (byHand.ours || byHand.theirs)) return { [ourSide]: byHand.ours, [theirSide]: byHand.theirs } as Record<Side, string | null>
  const of = (side: Side) => [...states].filter((s) => s.batting_side === side).sort((a, b) => a.innings_number - b.innings_number)
    .map((s) => inningsScore(s.total_runs ?? 0, s.wickets ?? 0, s.legal_balls ?? 0)).join(' & ') || null
  return { home: of('home'), away: of('away') }
}

/** The two sides' names, home first. */
export function sideNames(m: { our_team_side: Side; opponent?: { canonical_name: string } | null }, clubName: string): Record<Side, string> {
  const opp = m.opponent?.canonical_name ?? 'Opposition'
  return m.our_team_side === 'home' ? { home: clubName, away: opp } : { home: opp, away: clubName }
}
