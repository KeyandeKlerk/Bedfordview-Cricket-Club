import { randomUUID } from 'node:crypto'
import { signInAs } from './db'
import { createCompetition, listCompetitions, listGrounds, listOpponents, listSeasons } from '@/lib/db/club'
import { createFixture, type Match } from '@/lib/db/cricket'
import { listPlayersAdmin } from '@/lib/db/people'
import {
  acquireLock, completeMatch, endInnings, getScoringSetup, recordBall, releaseLock, startInnings, startMatch,
  type BallInput, type ScorerMatchPlayer, type TeamSide,
} from '@/lib/db/scoring'
import type { Db } from '@/lib/db/types'

/** Seeded player ids by first name (coach view, so it does not depend on the junior display rule). */
export async function squadIds(): Promise<Record<string, string>> {
  const players = await listPlayersAdmin(await signInAs('coach'))
  return Object.fromEntries(players.map((p) => [p.first_name, p.id]))
}

/** A fresh fixture (coach) against the seeded opponent, so specs never touch the seeded matches. */
export async function createMatch(opts: { xiSize?: number; overs?: number; inDays?: number; opponent?: string; competitionId?: string; teamId?: string; scoringMode?: 'club' | 'professional' } = {}): Promise<Match> {
  const coach = await signInAs('coach')
  const [seasons, comps, grounds, opps] = await Promise.all([
    listSeasons(coach), listCompetitions(coach), listGrounds(coach), listOpponents(coach),
  ])
  return createFixture(coach, {
    season_id: seasons[0].id,
    competition_id: opts.competitionId ?? comps.find((c) => c.name === 'Dev League')!.id,
    ...(opts.teamId ? { team_id: opts.teamId } : {}),
    ground_id: grounds[0].id,
    opponent_id: opps.find((o) => o.canonical_name === (opts.opponent ?? 'Hillcrest CC'))!.id,
    match_date: new Date(Date.now() + (opts.inDays ?? 0) * 86_400_000).toISOString(),
    xi_size: opts.xiSize ?? 2,
    overs_per_innings: opts.overs ?? 2,
    match_format: 't20',
    scoring_mode: opts.scoringMode ?? 'club',
    last_man_stands: false,
  })
}

/** A fresh junior competition in the seeded season (a match in it gets a junior team). */
export async function createJuniorCompetition(name: string): Promise<string> {
  const admin = await signInAs('admin')
  const [season] = await listSeasons(admin)
  const c = await createCompetition(admin, {
    name, season_id: season.id, category: 'junior', xi_size: 2, overs_per_innings: 2, match_format: 't20',
  })
  return c.id
}

type Patch = Partial<Omit<BallInput, 'id' | 'innings_id' | 'batter_id' | 'non_striker_id' | 'bowler_id'>>

/**
 * Drives a match through the real scoring RPCs as the scorer persona (its own lock session). Home = club XI by
 * player id, away = opposition by name; batting order = array order. Strike is not rotated: every ball is faced by
 * the current striker, which the RPCs accept.
 */
export class ScriptedScorer {
  readonly sessionId = randomUUID()
  private players: ScorerMatchPlayer[] = []
  inningsId = ''
  private seq = 1
  private legal = 0
  private bowlerIdx = 0
  private batting: TeamSide = 'home'

  private constructor(readonly db: Db, readonly matchId: string) {}

  static async start(matchId: string, homePlayerIds: string[], awayNames: string[]): Promise<ScriptedScorer> {
    const s = new ScriptedScorer(await signInAs('scorer'), matchId)
    await acquireLock(s.db, matchId, s.sessionId)
    const xi = (entries: object[]) => ({ short_side: false, players: entries })
    await startMatch(
      s.db, matchId,
      xi(homePlayerIds.map((id, i) => ({ player_id: id, is_captain: i === 0, is_keeper: i === 1, batting_order: i + 1 }))),
      xi(awayNames.map((name, i) => ({ name, is_captain: i === 0, is_keeper: i === 1, batting_order: i + 1 }))),
      'home', 'bat',
    )
    s.players = (await getScoringSetup(s.db, matchId)).players
    return s
  }

  private side(side: TeamSide) {
    return this.players.filter((p) => p.side === side).sort((a, b) => (a.batting_order ?? 0) - (b.batting_order ?? 0))
  }

  private get bowlers() {
    const f = this.side(this.batting === 'home' ? 'away' : 'home')
    return [f[f.length - 1], f[f.length - 2] ?? f[f.length - 1]]
  }

  async startInnings(n: number): Promise<string> {
    this.batting = n % 2 === 1 ? 'home' : 'away'
    const bat = this.side(this.batting)
    this.inningsId = await startInnings(this.db, this.matchId, n, bat[0].id, bat[1].id, this.bowlers[0].id)
    this.seq = 1
    this.legal = 0
    this.bowlerIdx = 0
    return this.inningsId
  }

  /** One delivery by the opening striker (non-striker the other opener); bowlers alternate each over. */
  async ball(patch: Patch = {}): Promise<void> {
    const bat = this.side(this.batting)
    if (this.legal > 0 && this.legal % 6 === 0 && !patch.extras_type) this.bowlerIdx = (this.legal / 6) % 2
    const ball = {
      id: randomUUID(), innings_id: this.inningsId,
      batter_id: bat[0].id, non_striker_id: bat[1].id, bowler_id: this.bowlers[this.bowlerIdx].id,
      ...patch,
    } as BallInput
    await recordBall(this.db, ball, this.seq++, this.sessionId)
    if (patch.extras_type !== 'wide' && patch.extras_type !== 'no_ball' && !patch.is_non_delivery) this.legal++
  }

  async endInnings(reason = 'E2E innings closed'): Promise<void> {
    await endInnings(this.db, this.inningsId, reason, this.sessionId)
  }

  async complete(): Promise<void> {
    await completeMatch(this.db, this.matchId, this.sessionId)
  }

  async release(): Promise<void> {
    await releaseLock(this.db, this.matchId, this.sessionId).catch(() => undefined)
  }
}
