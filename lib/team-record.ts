type Finished = { winning_side: string | null; our_team_side: string | null }

/** Won and lost from the structured result; ties, draws, abandoned and no-result matches are `other`. */
export function teamRecord(matches: Finished[]): { played: number; won: number; lost: number; other: number } {
  const won = matches.filter((m) => m.winning_side && m.winning_side === m.our_team_side).length
  const lost = matches.filter((m) => m.winning_side && m.winning_side !== m.our_team_side).length
  return { played: matches.length, won, lost, other: matches.length - won - lost }
}
