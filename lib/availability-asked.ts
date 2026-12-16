/**
 * The matches of a window a player is asked about. A request to everyone (`teamIds` null) is about all of them. A request
 * to some teams is about the matches of the player's own teams, plus any match of a team that was not asked. Someone
 * who was not asked may answer for any of them. The reminder job applies the same rule (`private.send_availability_reminders`).
 */
export function askedMatches<M extends { team: { id: string } }>(matches: M[], teamIds: string[] | null, squadTeams: ReadonlySet<string>): M[] {
  if (!teamIds || !teamIds.some((t) => squadTeams.has(t))) return matches
  return matches.filter((m) => squadTeams.has(m.team.id) || !teamIds.includes(m.team.id))
}
