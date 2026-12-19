import { randomBytes, randomUUID } from 'node:crypto'
import { createOpponent, createTeam, listEnabledModules, listGrounds, listSeasons } from '@/lib/db/club'
import { createFixture } from '@/lib/db/cricket'
import { createPlayer } from '@/lib/db/people'
import type { Db } from '@/lib/db/types'
import { throwIfAborted } from './abort'
import { anonClient, serviceClient } from './clients'
import { emptyRunFile, readRunFile, removeRunFile, writeRunFile, type RunFile } from './runfile'
import {
  PREFIX, isRunEmail, isRunOpponentName, isRunPlayerLastName, isRunTeamName, opponentName, playerLastName, scorerEmail, teamName,
} from './names'
import type { Target } from './target'

export { PREFIX }

export type Scorer = { email: string; password: string; userId: string }
export type Fixtures = {
  teamId: string
  opponentId: string
  seasonId: string
  groundId: string | null
  clubPlayerIds: string[]
  awayNames: { first_name: string; last_name: string }[]
  scorers: Scorer[]
}

const FIRST = ['Alex', 'Ben', 'Chris', 'Dan', 'Eli', 'Finn', 'Gus', 'Hugo', 'Ian', 'Jack', 'Kai', 'Leo']

/** Creates everything a run needs, recording each object in the run file as it goes. */
export async function setupFixtures(t: Target, slots: number, file: RunFile = readRunFile(t.ref) ?? emptyRunFile(t.ref)): Promise<Fixtures> {
  const db = serviceClient(t)
  const modules = await listEnabledModules(anonClient(t))
  if (!modules.includes('scoring')) throw new Error('Scoring is off for this club.')
  const [season] = await listSeasons(db)
  if (!season) throw new Error('This club has no season; add one before a load test.')
  const [ground] = await listGrounds(db)
  const save = () => writeRunFile(file)
  // This process owns the run file from before the first object exists (a second run then refuses to start).
  file.pid = process.pid
  save()

  const runId = randomUUID().replace(/-/g, '').slice(0, 8)
  const team = await createTeam(db, { name: teamName(runId), short_name: 'LT', category: 'senior', age_group: null, is_active: true })
  file.teamId = team.id; save()
  const opp = await createOpponent(db, { canonical_name: opponentName(runId) } as never)
  file.opponentId = opp.id; save()

  const clubPlayerIds: string[] = []
  for (let i = 0; i < 11; i++) {
    throwIfAborted()
    const p = await createPlayer(db, {
      first_name: FIRST[i], last_name: playerLastName(runId), is_junior: false, is_active: true,
      batting_style: null, bowling_style: null, playing_role: null, jersey_number: null,
    })
    clubPlayerIds.push(p.id)
    file.playerIds.push(p.id); save()
  }
  const awayNames = FIRST.slice(0, 11).map(first_name => ({ first_name, last_name: `Visitor ${runId}` }))

  const scorers: Scorer[] = []
  for (let i = 0; i < slots; i++) {
    throwIfAborted()
    const email = scorerEmail(runId, i)
    const password = `${randomBytes(18).toString('base64url')}aA1` // the auth password rule wants lower, upper and digit
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true })
    if (error || !data.user) throw new Error(`Could not create ${email}: ${error?.message}`)
    file.userIds.push(data.user.id); save()
    // The one direct table write: a throwaway account's role (deleting the account removes it).
    const { error: roleError } = await db.from('user_roles').insert({ user_id: data.user.id, role: 'scorer' })
    if (roleError) throw new Error(`Could not grant scorer to ${email}: ${roleError.message}`)
    scorers.push({ email, password, userId: data.user.id })
  }
  return { teamId: team.id, opponentId: opp.id, seasonId: season.id, groundId: ground?.id ?? null, clubPlayerIds, awayNames, scorers }
}

/** A fresh friendly for one slot: kick-off now, in the latest season, recorded in the run file. */
export async function newSlotMatch(t: Target, f: Fixtures, overs: number): Promise<string> {
  throwIfAborted()
  const db = serviceClient(t)
  const m = await createFixture(db, {
    season_id: f.seasonId, competition_id: null, team_id: f.teamId, opponent_id: f.opponentId, ground_id: f.groundId,
    match_date: new Date().toISOString(), our_team_side: 'home', match_format: 't20', scoring_mode: 'club',
    overs_per_innings: overs, xi_size: 11, last_man_stands: false, max_overs_per_bowler: Math.ceil(overs / 5),
    free_hit_on_no_ball: true,
  })
  const file = readRunFile(t.ref) ?? emptyRunFile(t.ref)
  file.matchIds.push(m.id)
  writeRunFile(file)
  return m.id
}

async function del(db: Db, table: string, column: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0
  type Deletable = { delete(): { in(c: string, v: string[]): { select(c: string): PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> } } }
  const { data, error } = await (db.from(table as never) as unknown as Deletable).delete().in(column, ids).select(column)
  if (error) throw new Error(`Could not delete from ${table}: ${error.message}`)
  return data?.length ?? 0
}

type Named = { id: string; name: string }

async function runTeams(db: Db): Promise<string[]> {
  const rows = ((await db.from('teams').select('id, name').like('name', `${PREFIX} %`)).data ?? []) as Named[]
  return rows.filter(r => isRunTeamName(r.name)).map(r => r.id)
}
async function runOpponents(db: Db): Promise<string[]> {
  const rows = ((await db.from('opponents').select('id, canonical_name').like('canonical_name', `${PREFIX} XI %`)).data ?? []) as { id: string; canonical_name: string }[]
  return rows.filter(r => isRunOpponentName(r.canonical_name)).map(r => r.id)
}
async function runPlayers(db: Db): Promise<string[]> {
  const rows = ((await db.from('players').select('id, last_name').like('last_name', `${PREFIX} %`)).data ?? []) as { id: string; last_name: string }[]
  return rows.filter(r => isRunPlayerLastName(r.last_name)).map(r => r.id)
}
async function runAccounts(db: Db): Promise<string[]> {
  const ids: string[] = []
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw new Error(`Could not list accounts: ${error.message}`)
    for (const u of data.users) if (u.email && isRunEmail(u.email)) ids.push(u.id)
    if (data.users.length < 1000) break
  }
  return ids
}

/**
 * Removes everything a run created (safe to call again, and from the run file alone): what the run file lists,
 * plus anything carrying the exact generated names (a run that crashed before writing an id). Only matches of
 * those teams, or listed in the run file, are deleted. The run file is removed only when nothing is left.
 */
export async function cleanup(t: Target, file: RunFile | null = readRunFile(t.ref)): Promise<{ removed: Record<string, number>; leftovers: string[] }> {
  const db = serviceClient(t)
  const removed: Record<string, number> = {}
  const teamIds = [...new Set([...(file?.teamId ? [file.teamId] : []), ...(await runTeams(db))])]
  const oppIds = [...new Set([...(file?.opponentId ? [file.opponentId] : []), ...(await runOpponents(db))])]
  const byTeam = teamIds.length ? (await db.from('matches').select('id').in('team_id', teamIds)).data?.map(r => r.id) ?? [] : []
  const matchIds = [...new Set([...(file?.matchIds ?? []), ...byTeam])]

  removed.matches = await del(db, 'matches', 'id', matchIds)
  removed.oppositionPlayers = await del(db, 'opposition_players', 'opponent_id', oppIds)
  removed.opponents = await del(db, 'opponents', 'id', oppIds)
  removed.players = await del(db, 'players', 'id', [...new Set([...(file?.playerIds ?? []), ...(await runPlayers(db))])])
  removed.teams = await del(db, 'teams', 'id', teamIds)

  removed.accounts = 0
  for (const id of new Set([...(file?.userIds ?? []), ...(await runAccounts(db))])) {
    const { error } = await db.auth.admin.deleteUser(id)
    if (!error) removed.accounts++
    else if (!/not.?found/i.test(error.message)) throw new Error(`Could not delete account ${id}: ${error.message}`)
  }

  const leftovers: string[] = []
  const left = (n: number, label: string) => { if (n) leftovers.push(`${n} ${label}`) }
  left((await runTeams(db)).length, 'teams')
  left((await runOpponents(db)).length, 'opponents')
  left((await runPlayers(db)).length, 'players')
  left((await runAccounts(db)).length, 'scorer accounts')
  if (matchIds.length) left((await db.from('matches').select('id').in('id', matchIds)).data?.length ?? 0, 'matches')
  if (leftovers.length === 0) removeRunFile(t.ref)
  return { removed, leftovers }
}
