import { competitionLabel } from '@/lib/cricket/match-label'
import { notFound } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import ScorerShell from '@/components/scorer/ScorerShell'
import { toScorerPlayer } from '@/components/scorer/scorerIo'
import { isDbError } from '@/lib/db/errors'
import { getSession } from '@/lib/db/session'
import { getAllMatchBalls, getMatch, listOppositionPlayers, type MatchWithRefs } from '@/lib/db/cricket'
import { getEntitlements, hasFeature } from '@/lib/db/club'
import { getSelection } from '@/lib/db/availability'
import { listPlayersAdmin, listSquad } from '@/lib/db/people'
import { getScoringSetup, type ScorerInnings } from '@/lib/db/scoring'
import type { BallEvent } from '@/lib/cricket/types'
import type { Db } from '@/lib/db/types'

export const dynamic = 'force-dynamic'

type RosterPlayer = { id: string; first_name: string; last_name: string; _preselected?: boolean; _position?: number }

/** Every page of a paged lib/db list (rosters are small; capped defensively). */
async function allPages<T>(fetch: (page: number) => Promise<T[]>): Promise<T[]> {
  const out: T[] = []
  for (let page = 0; page < 20; page++) {
    const rows = await fetch(page)
    out.push(...rows)
    if (rows.length < 100) break
  }
  return out
}

/**
 * Active players the scorer may pick: full names where RLS shows the player row (coach/admin: everyone;
 * scorer: adults), else the public display name (junior display rule).
 */
async function loadRoster(db: Db): Promise<RosterPlayer[]> {
  const [squad, full] = await Promise.all([
    allPages((page) => listSquad(db, { page })).catch(() => []),
    allPages((page) => listPlayersAdmin(db, { page, status: 'active' })).catch(() => []),
  ])
  const byId = new Map<string, RosterPlayer>()
  for (const p of squad) {
    if (p.id && p.is_active !== false) byId.set(p.id, { id: p.id, first_name: p.display_name ?? 'Player', last_name: '' })
  }
  for (const p of full) byId.set(p.id, { id: p.id, first_name: p.first_name, last_name: p.last_name })
  return [...byId.values()].sort((a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name))
}

function toInnings(i: ScorerInnings) {
  return {
    id: i.id, innings_number: i.innings_number, batting_side: i.batting_side, status: i.status, target: i.target,
    bonus_runs: i.bonus_runs, is_dls: i.is_dls, total_overs_override: i.total_overs_override,
    opening_striker_id: i.opening_striker_id, opening_non_striker_id: i.opening_non_striker_id,
    opening_bowler_id: i.opening_bowler_id,
  }
}

export default async function ScorerPage({ params }: { params: Promise<{ id: string }> }) {
  // app/admin/matches/[id]/score/layout.tsx guards the scorer capability.
  const { id: matchId } = await params
  const db = await createServerDb()

  let match: MatchWithRefs
  try {
    match = await getMatch(db, matchId)
  } catch (e) {
    if (isDbError(e, 'NOT_FOUND')) notFound()
    throw e
  }

  const [session, setup, entitlements, roster, selection, oppositionList] = await Promise.all([
    getSession(db),
    getScoringSetup(db, matchId),
    getEntitlements(db).catch(() => null),
    loadRoster(db),
    getSelection(db, matchId).catch(() => []),
    listOppositionPlayers(db, match.opponent_id).catch(() => []),
  ])

  // Pre-populate the XI from the coach's (announced) selection; else the full active roster.
  const picks = selection.filter((s) => s.role === 'player' && s.status !== 'withdrawn' && s.status !== 'did_not_play')
  const pickPos = new Map(picks.map((s) => [s.player_id, s.position ?? 99]))
  const availablePlayers: RosterPlayer[] = roster.map((p) =>
    pickPos.has(p.id) ? { ...p, _preselected: true, _position: pickPos.get(p.id) } : p)

  // Active innings: the live one; during a break the closed one (its pending successor holds the target).
  const innings = setup.innings
  const live = innings.find((i) => i.status === 'in_progress')
  const pending = innings.find((i) => i.status === 'pending') ?? null
  const closed = [...innings].reverse().find((i) => i.status === 'completed' || i.status === 'declared') ?? null
  const active = live ?? (pending && closed ? closed : closed ?? null)

  const initialBalls = active ? ((await getAllMatchBalls(db, matchId, active.id)) as unknown as BallEvent[]) : []

  // Tier-2 annotations need the professional_scoring entitlement as well as a professional match.
  const professional = match.scoring_mode === 'professional' && !!entitlements && hasFeature(entitlements, 'professional_scoring')

  return (
    <ScorerShell
      match={{
        id: match.id,
        overs_per_innings: match.overs_per_innings,
        free_hit_on_no_ball: match.free_hit_on_no_ball,
        our_team_side: match.our_team_side,
        opponentName: match.opponent?.canonical_name,
        competitionName: competitionLabel(match),
        matchDate: match.match_date,
        initialTossWonBy: match.toss_won_by ?? null,
        initialTossDecision: match.toss_decision ?? null,
        scoring_mode: professional ? 'professional' : 'club',
        status: match.status,
        xi_size: match.xi_size,
        last_man_stands: match.last_man_stands,
        max_overs_per_bowler: match.max_overs_per_bowler,
        resultText: match.result_text,
      }}
      oppositionList={oppositionList.map(({ archived: _archived, ...option }) => option)}
      innings={active ? toInnings(active) : null}
      nextInnings={!live && pending ? toInnings(pending) : null}
      initialBalls={initialBalls}
      allPlayers={setup.players.map(toScorerPlayer)}
      playerNames={Object.fromEntries(setup.players.map((p) => [p.id, p.name]))}
      availablePlayers={availablePlayers}
      currentUserId={session.userId}
    />
  )
}
