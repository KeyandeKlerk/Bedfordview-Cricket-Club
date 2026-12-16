import { afterAll, expect, it } from 'vitest'
import { createFixture, getMatch, listResults, recordMatchResult, type Match } from '@/lib/db/cricket'
import { listOpponents, listSeasons, listTeams } from '@/lib/db/club'
import { anonDb, serviceDb, signInAs } from './helpers'
import type { Db } from '@/lib/db/types'

const made: string[] = []
// Other files read the seeded results, so nothing stays behind.
afterAll(async () => { await serviceDb().from('matches').delete().in('id', made).throwOnError() })

async function fixture(coach: Db, hoursFromNow: number): Promise<Match> {
  const [seasons, teams, opps] = await Promise.all([listSeasons(coach), listTeams(coach), listOpponents(coach)])
  const m = await createFixture(coach, {
    season_id: seasons[0].id, team_id: teams.find((t) => t.category === 'senior')!.id, competition_id: null, opponent_id: opps[0].id,
    match_date: new Date(Date.now() + hoursFromNow * 3_600_000).toISOString(), xi_size: 11, overs_per_innings: 20, match_format: 't20', scoring_mode: 'club', last_man_stands: false,
  })
  made.push(m.id)
  return m
}

it('a coach enters and corrects a result; visitors see it, with its scores', async () => {
  const coach = await signInAs('coach')
  const m = await fixture(coach, -5)
  expect(await recordMatchResult(coach, m.id, { result_type: 'win', margin_runs: 4, our_score: '150/6 (20)', their_score: '146' })).toMatch(/won by 4 runs$/)
  const seen = await getMatch(anonDb(), m.id)
  expect([seen.status, seen.our_score, seen.their_score, seen.winning_side]).toEqual(['completed', '150/6 (20)', '146', seen.our_team_side])
  expect((await listResults(anonDb())).map((r) => r.id)).toContain(m.id)
  expect(await recordMatchResult(coach, m.id, { result_type: 'draw' })).toBe('Match drawn')
  expect((await getMatch(anonDb(), m.id)).our_score).toBeNull()
})

it('not before the match, not by a scorer', async () => {
  const coach = await signInAs('coach')
  const next = await fixture(coach, 48)
  await expect(recordMatchResult(coach, next.id, { result_type: 'win' })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' })
  await expect(recordMatchResult(await signInAs('scorer'), next.id, { result_type: 'win' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
})
