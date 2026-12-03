import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { anonDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import type { Db } from '@/lib/db/types'
import { listCompetitions, listGrounds, listOpponents, listSeasons } from '@/lib/db/club'
import { createFixture } from '@/lib/db/cricket'
import { listSquad } from '@/lib/db/people'
import {
  acquireLock, renewLock, releaseLock, getScoringStatus, startMatch, startInnings, recordBall, undoLastBall, correctBall,
  endInnings, completeMatch, abandonMatch, awardPenaltyRuns, conflictCurrentMax,
  reviseInnings, listScorers, myPendingHandover, requestHandover, acceptHandover,
  type BallInput, type XiInput,
} from '@/lib/db/scoring'

async function newFixture(): Promise<string> {
  const db = anonDb()
  let season: Awaited<ReturnType<typeof listSeasons>>[number] | undefined
  let competition: Awaited<ReturnType<typeof listCompetitions>>[number] | undefined
  for (const s of await listSeasons(db)) {
    const [c] = await listCompetitions(db, { seasonId: s.id })
    if (c && c.match_format !== 'test') { season = s; competition = c; break }
  }
  if (!season || !competition) throw new Error('no seeded season with a limited-overs competition')
  const [opponent] = await listOpponents(db)
  const [ground] = await listGrounds(db)
  const coach = await signInAs('coach')
  const m = await createFixture(coach, {
    season_id: season.id, competition_id: competition.id, opponent_id: opponent.id, ground_id: ground.id,
    // Dated before the seeded result so matches this suite completes never head listResults() for other suites.
    match_date: new Date(Date.now() - 60 * 86400_000).toISOString(), our_team_side: 'home',
    match_format: competition.match_format, scoring_mode: 'club', overs_per_innings: 20, xi_size: 11, last_man_stands: false,
  })
  return m.id
}

async function xis(db: Db): Promise<{ home: XiInput; away: XiInput }> {
  const squad = (await listSquad(db)).filter((p) => p.id).slice(0, 11)
  if (squad.length < 11) throw new Error('need 11 seeded players')
  return {
    home: { short_side: false, players: squad.map((p, i) => ({ player_id: p.id!, is_captain: i === 0, is_keeper: i === 1, batting_order: i + 1 })) },
    away: Array.from({ length: 11 }, (_, i) => ({ name: `Opp ${i + 1}`, is_captain: i === 0, is_keeper: i === 1, batting_order: i + 1 })),
  }
}

type Live = { db: Db; matchId: string; sessionId: string; inningsId: string; home: string[]; away: string[] }

/** Fresh fixture → lock → start_match (home bats) → innings 1 openers. */
async function liveMatch(): Promise<Live> {
  const matchId = await newFixture()
  const db = await signInAs('scorer')
  const sessionId = randomUUID()
  await acquireLock(db, matchId, sessionId)
  const { home, away } = await xis(db)
  await startMatch(db, matchId, home, away, 'home', 'bat')
  const mps = await sideIds(db, matchId)
  const inningsId = await startInnings(db, matchId, 1, mps.home[0], mps.home[1], mps.away[0])
  return { db, matchId, sessionId, inningsId, ...mps }
}

async function sideIds(db: Db, matchId: string): Promise<{ home: string[]; away: string[] }> {
  const { data, error } = await db.from('match_players').select('id, side, batting_order').eq('match_id', matchId).order('batting_order')
  if (error) throw error
  return { home: data.filter((r) => r.side === 'home').map((r) => r.id), away: data.filter((r) => r.side === 'away').map((r) => r.id) }
}

function ball(l: Pick<Live, 'inningsId' | 'home' | 'away'>, extra: Partial<BallInput> = {}): BallInput {
  return { id: randomUUID(), innings_id: l.inningsId, batter_id: l.home[0], non_striker_id: l.home[1], bowler_id: l.away[0], runs_off_bat: 0, ...extra }
}

describe('scoring', () => {
  it('lock_acquire_renew_release', async () => {
    const matchId = await newFixture()
    const db = await signInAs('scorer')
    const sid = randomUUID()
    expect(await acquireLock(db, matchId, sid)).toMatchObject({ held: true })
    expect(await renewLock(db, matchId, sid)).toMatchObject({ held: true })
    const status = await getScoringStatus(db, matchId)
    expect(status?.scorer_display_name).toBeTruthy()
    await releaseLock(db, matchId, sid)
    expect(await getScoringStatus(db, matchId)).toBeNull()
    await expect(renewLock(db, matchId, sid)).rejects.toSatisfy((e) => isDbError(e, 'NOT_LOCK_HOLDER'))
  })

  it('second_session_lock_held', async () => {
    const matchId = await newFixture()
    const scorer = await signInAs('scorer')
    const sid = randomUUID()
    await acquireLock(scorer, matchId, sid)
    const admin = await signInAs('admin')
    const err = await acquireLock(admin, matchId, randomUUID()).catch((e) => e)
    expect(isDbError(err, 'LOCK_HELD')).toBe(true)
    expect(err.detail).toMatch(/Scoring is in progress by/)
    // A second tab of the same user is also a different session.
    await expect(acquireLock(scorer, matchId, randomUUID())).rejects.toSatisfy((e) => isDbError(e, 'LOCK_HELD'))
    await releaseLock(scorer, matchId, sid)
  })

  it('start_match_and_innings', async () => {
    const l = await liveMatch()
    const { data: m } = await l.db.from('matches').select('status, toss_won_by, toss_decision').eq('id', l.matchId).single()
    expect(m).toMatchObject({ status: 'in_progress', toss_won_by: 'home', toss_decision: 'bat' })
    expect(l.home).toHaveLength(11)
    expect(l.away).toHaveLength(11)
    const { data: inn } = await l.db.from('innings').select('innings_number, batting_side, status').eq('id', l.inningsId).single()
    expect(inn).toMatchObject({ innings_number: 1, batting_side: 'home', status: 'in_progress' })
  })

  it('record_ball_replay_idempotent', async () => {
    const l = await liveMatch()
    const b = ball(l, { runs_off_bat: 4, is_boundary_four: true })
    const row = await recordBall(l.db, b, 1, l.sessionId)
    expect(row).toMatchObject({ id: b.id, sequence_number: 1, over_number: 0, ball_in_over: 0, runs_off_bat: 4, match_id: l.matchId })
    // Replay (stale expected sequence is ignored for a known id) returns the stored row unchanged.
    const again = await recordBall(l.db, b, 1, l.sessionId)
    expect(again).toEqual(row)
    const { count } = await l.db.from('ball_events').select('id', { count: 'exact', head: true }).eq('innings_id', l.inningsId)
    expect(count).toBe(1)
  })

  it('stale_sequence_conflict_maps', async () => {
    const l = await liveMatch()
    await recordBall(l.db, ball(l), 1, l.sessionId)
    await recordBall(l.db, ball(l), 2, l.sessionId)
    const err = await recordBall(l.db, ball(l), 2, l.sessionId).catch((e) => e)
    expect(isDbError(err, 'SEQUENCE_CONFLICT')).toBe(true)
    expect(conflictCurrentMax(err)).toBe(2)
    // Wrong session → NOT_LOCK_HOLDER
    await expect(recordBall(l.db, ball(l), 3, randomUUID())).rejects.toSatisfy((e) => isDbError(e, 'NOT_LOCK_HOLDER'))
  })

  it('undo_then_replay_rejected', async () => {
    const l = await liveMatch()
    const b = ball(l, { runs_off_bat: 1 })
    await recordBall(l.db, b, 1, l.sessionId)
    expect(await undoLastBall(l.db, l.inningsId, l.sessionId)).toBe(b.id)
    const err = await recordBall(l.db, b, 1, l.sessionId).catch((e) => e)
    expect(isDbError(err, 'INVALID_BALL')).toBe(true)
    expect(err.detail).toMatch(/^UNDONE:/)
  })

  it('correct_ball_full_patch_on_an_earlier_ball', async () => {
    // The patch shape ScorerShell sends (P2-19): every correctable field, fielder2 cleared.
    const l = await liveMatch()
    const wicket = ball(l, { dismissal_type: 'bowled', dismissed_player_id: l.home[0] })
    await recordBall(l.db, wicket, 1, l.sessionId)
    await recordBall(l.db, ball(l, { batter_id: l.home[2], runs_off_bat: 1 }), 2, l.sessionId)
    const full = {
      runs_off_bat: 0, extras_type: null, extras_runs: 0, noball_runs_type: null,
      is_boundary_four: false, is_boundary_six: false,
      batter_id: l.home[0], non_striker_id: l.home[1], bowler_id: l.away[1],
      dismissal_type: 'caught' as const, dismissed_player_id: l.home[0], fielder_id: l.away[3],
      fielder_substitute_name: null, fielder2_id: null, fielder2_substitute_name: null,
    }
    const row = await correctBall(l.db, wicket.id, full, l.sessionId)
    expect(row).toMatchObject({ dismissal_type: 'caught', fielder_id: l.away[3], bowler_id: l.away[1] })
    // The server re-validates the innings: a run out of a batter who is not at the crease is refused.
    await expect(correctBall(l.db, wicket.id, { ...full, dismissal_type: 'run_out', dismissed_player_id: l.home[5] }, l.sessionId))
      .rejects.toSatisfy((e) => isDbError(e, 'INVALID_BALL') || isDbError(e, 'INVALID_INPUT'))
  })

  it('award_penalty_runs_updates_total', async () => {
    const l = await liveMatch()
    await recordBall(l.db, ball(l, { runs_off_bat: 2 }), 1, l.sessionId)
    await awardPenaltyRuns(l.db, l.matchId, 'home', 5, 'Ball hit fielding helmet', l.sessionId)
    const { data } = await l.db.from('innings').select('bonus_runs').eq('id', l.inningsId).single()
    expect(data?.bonus_runs).toBe(5)
    const { data: live } = await l.db.from('live_match_state').select('total_runs').eq('innings_id', l.inningsId).single()
    expect(live?.total_runs).toBe(7)
  })

  it('complete_match_sets_result', async () => {
    const l = await liveMatch()
    await recordBall(l.db, ball(l, { runs_off_bat: 4, is_boundary_four: true }), 1, l.sessionId)
    await endInnings(l.db, l.inningsId, 'Test: innings closed', l.sessionId)
    const inn2 = await startInnings(l.db, l.matchId, 2, l.away[0], l.away[1], l.home[0])
    await recordBall(l.db, { id: randomUUID(), innings_id: inn2, batter_id: l.away[0], non_striker_id: l.away[1], bowler_id: l.home[0], runs_off_bat: 1 }, 1, l.sessionId)
    await endInnings(l.db, inn2, 'Test: innings closed', l.sessionId)
    const result = await completeMatch(l.db, l.matchId, l.sessionId)
    expect(result).toBeTruthy()
    const { data: m } = await l.db.from('matches').select('status, result_type, winning_side, margin_runs').eq('id', l.matchId).single()
    expect(m).toMatchObject({ status: 'completed', result_type: 'win', winning_side: 'home', margin_runs: 3 })
    expect(await getScoringStatus(l.db, l.matchId)).toBeNull() // complete_match releases the lock
  })

  it('abandon_match_needs_no_lock', async () => {
    const matchId = await newFixture()
    const coach = await signInAs('coach')
    await abandonMatch(coach, matchId, 'Rain')
    const { data: m } = await coach.from('matches').select('status, result_type').eq('id', matchId).single()
    expect(m).toMatchObject({ status: 'abandoned', result_type: 'abandoned' })
  })

  it('revise_innings_sets_overs_and_dls_target', async () => {
    const l = await liveMatch()
    await reviseInnings(l.db, l.inningsId, { overs: 15 }, l.sessionId)
    await reviseInnings(l.db, l.inningsId, { target: 120, isDls: true }, l.sessionId)
    const { data } = await l.db.from('innings').select('total_overs_override, target, is_dls').eq('id', l.inningsId).single()
    expect(data).toEqual({ total_overs_override: 15, target: 120, is_dls: true })
    await expect(reviseInnings(l.db, l.inningsId, { overs: 0 }, l.sessionId)).rejects.toSatisfy((e) => isDbError(e, 'INVALID_INPUT'))
    await expect(reviseInnings(l.db, l.inningsId, { overs: 10 }, randomUUID())).rejects.toSatisfy((e) => isDbError(e, 'NOT_LOCK_HOLDER'))
  })

  it('list_scorers_and_pending_handover', async () => {
    const l = await liveMatch()
    const scorers = await listScorers(l.db)
    const admin = await signInAs('admin')
    const { data: { user: adminUser } } = await admin.auth.getUser()
    expect(scorers.some((s) => s.user_id === adminUser!.id && s.display_name)).toBe(true)
    expect(Object.keys(scorers[0]).sort()).toEqual(['display_name', 'user_id'])
    expect(await myPendingHandover(admin, l.matchId)).toBe(false)
    await requestHandover(l.db, l.matchId, adminUser!.id)
    expect(await myPendingHandover(admin, l.matchId)).toBe(true)
    expect(await myPendingHandover(l.db, l.matchId)).toBe(false)
    await acceptHandover(admin, l.matchId, randomUUID())
    await expect(recordBall(l.db, ball(l), 1, l.sessionId)).rejects.toSatisfy((e) => isDbError(e, 'NOT_LOCK_HOLDER'))
    const player = await signInAs('player')
    await expect(listScorers(player)).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })
})
