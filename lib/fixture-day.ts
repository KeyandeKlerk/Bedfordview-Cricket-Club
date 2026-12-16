// lib/fixture-day.ts: one day, many teams (roadmap 3.2). Pure row state for /admin/matches/day.
import type { Competition, TeamWithEntries } from '@/lib/db/club'
import type { FixtureInput } from '@/lib/db/cricket'
import { FRIENDLY, playingConditions } from '@/lib/cricket/fixture-input'

export type Side = 'home' | 'away'
/** The values at the top; every ticked row uses them unless it has its own. */
export interface Shared { opponentId: string; groundId: string; time: string; side: Side }
/** null = the shared value. `competitionId` '' = not chosen yet. */
export interface DayRow { on: boolean; opponentId: string | null; groundId: string | null; time: string | null; side: Side | null; competitionId: string }

/** The competitions a team may play in, the ones it is entered in first. */
export function competitionsFor(team: TeamWithEntries, competitions: Competition[]): Competition[] {
  const entered = (c: Competition) => team.entries.some((e) => e.competition.id === c.id)
  return competitions
    .filter((c) => c.category === team.category || entered(c))
    .sort((a, b) => Number(entered(b)) - Number(entered(a)) || a.name.localeCompare(b.name))
}

/** `competitions`: the active ones of the season. Chosen already when the team is entered in exactly one of them. */
export function newRow(team: TeamWithEntries, competitions: Competition[]): DayRow {
  const entered = competitions.filter((c) => team.entries.some((e) => e.competition.id === c.id))
  return { on: false, opponentId: null, groundId: null, time: null, side: null, competitionId: entered.length === 1 ? entered[0].id : '' }
}

export function resolveRow(row: DayRow, shared: Shared): Shared {
  return { opponentId: row.opponentId ?? shared.opponentId, groundId: row.groundId ?? shared.groundId, time: row.time ?? shared.time, side: row.side ?? shared.side }
}

/** What a ticked row still needs, in words; null when it is complete. */
export function rowProblem(row: DayRow, shared: Shared): string | null {
  const r = resolveRow(row, shared)
  const missing = [!r.opponentId && 'an opponent', !row.competitionId && 'a competition (or Friendly)', !r.time && 'a start time'].filter(Boolean)
  return missing.length === 0 ? null : `needs ${missing.join(' and ')}`
}

export function rowFixture(
  team: TeamWithEntries, row: DayRow, shared: Shared, date: string, competitions: Competition[],
  club: { seasonId: string; xiSize: number; scoringMode: 'club' | 'professional' },
): FixtureInput {
  const r = resolveRow(row, shared)
  const competition = row.competitionId === FRIENDLY ? null : competitions.find((c) => c.id === row.competitionId)
  if (competition === undefined) throw new Error(`unknown competition for ${team.name}`)
  return {
    season_id: club.seasonId, team_id: team.id, competition_id: competition?.id ?? null,
    opponent_id: r.opponentId, ground_id: r.groundId || null,
    match_date: new Date(`${date}T${r.time}`).toISOString(), our_team_side: r.side,
    free_hit_on_no_ball: competition?.free_hit_on_no_ball ?? true,
    ...playingConditions(competition, { overs: 20, players: club.xiSize, maxOvers: null, lastManStands: false }),
    scoring_mode: club.scoringMode,
  }
}
