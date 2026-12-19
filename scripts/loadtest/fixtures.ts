import { randomBytes, randomUUID } from 'node:crypto'
import { createOpponent, createTeam, listEnabledModules, listGrounds, listSeasons } from '@/lib/db/club'
import { createFixture } from '@/lib/db/cricket'
import { createPlayer } from '@/lib/db/people'
import { abandonMatch } from '@/lib/db/scoring'
import type { Db } from '@/lib/db/types'
import { anonClient, serviceClient } from './clients'
import { emptyRunFile, readRunFile, removeRunFile, writeRunFile, type RunFile } from './runfile'
import type { Target } from './target'

export const PREFIX = 'Load test'
const EMAIL_PREFIX = 'loadtest+'
const EMAIL_DOMAIN = '@example.invalid'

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

  const runId = randomUUID().slice(0, 8)
  const team = await createTeam(db, { name: `${PREFIX} ${runId}`, short_name: 'LT', category: 'senior', age_group: null, is_active: true })
  file.teamId = team.id; save()
  const opp = await createOpponent(db, { canonical_name: `${PREFIX} XI ${runId}` } as never)
  file.opponentId = opp.id; save()

  const clubPlayerIds: string[] = []
  for (let i = 0; i < 11; i++) {
    const p = await createPlayer(db, {
      first_name: FIRST[i], last_name: `${PREFIX} ${runId}`, is_junior: false, is_active: true,
      batting_style: null, bowling_style: null, playing_role: null, jersey_number: null,
    })
    clubPlayerIds.push(p.id)
    file.playerIds.push(p.id); save()
  }
  const awayNames = FIRST.slice(0, 11).map(first_name => ({ first_name, last_name: `Visitor ${runId}` }))

  const scorers: Scorer[] = []
  for (let i = 0; i < slots; i++) {
    const email = `${EMAIL_PREFIX}${runId}-${i}${EMAIL_DOMAIN}`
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

/**
 * Removes everything a run created (safe to call again, and from the run file alone), then looks for anything
 * still named like a load test. The run file is removed only when nothing is left.
 */
export async function cleanup(t: Target, file: RunFile | null = readRunFile(t.ref)): Promise<{ removed: Record<string, number>; leftovers: string[] }> {
  const db = serviceClient(t)
  const removed: Record<string, number> = {}
  // Anything found by name joins the run file's ids, so a run that crashed before writing an id is still cleaned.
  const teams = (await db.from('teams').select('id').like('name', `${PREFIX}%`)).data?.map(r => r.id) ?? []
  const opps = (await db.from('opponents').select('id').like('canonical_name', `${PREFIX}%`)).data?.map(r => r.id) ?? []
  const teamIds = [...new Set([...(file?.teamId ? [file.teamId] : []), ...teams])]
  const oppIds = [...new Set([...(file?.opponentId ? [file.opponentId] : []), ...opps])]
  const byTeam = teamIds.length ? (await db.from('matches').select('id').in('team_id', teamIds)).data?.map(r => r.id) ?? [] : []
  const matchIds = [...new Set([...(file?.matchIds ?? []), ...byTeam])]

  const live = matchIds.length
    ? (await db.from('matches').select('id, status').in('id', matchIds).in('status', ['in_progress', 'innings_break'])).data ?? []
    : []
  for (const m of live) await abandonMatch(db, m.id, PREFIX).catch(() => undefined)

  removed.matches = await del(db, 'matches', 'id', matchIds)
  removed.oppositionPlayers = await del(db, 'opposition_players', 'opponent_id', oppIds)
  removed.opponents = await del(db, 'opponents', 'id', oppIds)
  const players = (await db.from('players').select('id').like('last_name', `${PREFIX}%`)).data?.map(r => r.id) ?? []
  removed.players = await del(db, 'players', 'id', [...new Set([...(file?.playerIds ?? []), ...players])])
  removed.teams = await del(db, 'teams', 'id', teamIds)

  const userIds = new Set(file?.userIds ?? [])
  for (let page = 1; page < 50; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    for (const u of data?.users ?? []) if (u.email?.startsWith(EMAIL_PREFIX) && u.email.endsWith(EMAIL_DOMAIN)) userIds.add(u.id)
    if (!data || data.users.length < 1000) break
  }
  removed.accounts = 0
  for (const id of userIds) {
    const { error } = await db.auth.admin.deleteUser(id)
    if (!error) removed.accounts++
    else if (!/not.?found/i.test(error.message)) throw new Error(`Could not delete account ${id}: ${error.message}`)
  }

  const leftovers: string[] = []
  const check = async (label: string, q: PromiseLike<{ data: unknown[] | null }>) => {
    const n = (await q).data?.length ?? 0
    if (n) leftovers.push(`${n} ${label}`)
  }
  await check('teams', db.from('teams').select('id').like('name', `${PREFIX}%`))
  await check('opponents', db.from('opponents').select('id').like('canonical_name', `${PREFIX}%`))
  await check('players', db.from('players').select('id').like('last_name', `${PREFIX}%`))
  if (matchIds.length) await check('matches', db.from('matches').select('id').in('id', matchIds))
  if (leftovers.length === 0) removeRunFile(t.ref)
  return { removed, leftovers }
}
