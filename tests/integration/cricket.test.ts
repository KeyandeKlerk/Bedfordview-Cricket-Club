import { describe, it, expect, vi } from 'vitest'
import { anonDb, serviceDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import { listCompetitions, listGrounds, listOpponents, listSeasons } from '@/lib/db/club'
import {
  listFixtures, listResults, getMatch, getScorecard, getMatchBalls, listLiveMatches,
  createFixture, updateFixture, deleteFixture, countWins, subscribeMatch,
} from '@/lib/db/cricket'

async function fixtureInput() {
  const db = anonDb()
  // Other suites create empty future seasons, so pick the first season that has a competition.
  let season: Awaited<ReturnType<typeof listSeasons>>[number] | undefined
  let competition: Awaited<ReturnType<typeof listCompetitions>>[number] | undefined
  for (const s of await listSeasons(db)) {
    const [c] = await listCompetitions(db, { seasonId: s.id })
    if (c) { season = s; competition = c; break }
  }
  if (!season || !competition) throw new Error('no seeded season with a competition')
  const [opponent] = await listOpponents(db)
  const [ground] = await listGrounds(db)
  return {
    season_id: season.id, competition_id: competition.id, opponent_id: opponent.id, ground_id: ground.id,
    match_date: new Date(Date.now() + 20 * 86400_000).toISOString(),
    match_format: competition.match_format, scoring_mode: 'club', overs_per_innings: 20, xi_size: 11, last_man_stands: false,
  }
}

describe('cricket', () => {
  it('results_lists_seeded_match', async () => {
    const results = await listResults(anonDb())
    expect(results.length).toBeGreaterThan(0)
    const m = results[0]
    expect(m.status).toBe('completed')
    expect(m.opponent.canonical_name).toBe('Riverside CC')
    expect(m.competition.name).toBeTruthy()
  })

  it('fixtures_list_upcoming', async () => {
    const fixtures = await listFixtures(anonDb())
    expect(fixtures.length).toBeGreaterThan(0)
    expect(fixtures.every((f) => f.status === 'upcoming')).toBe(true)
    expect(await listFixtures(anonDb(), { from: '2999-01-01T00:00:00Z' })).toEqual([])
    expect(await listFixtures(anonDb(), { category: 'no-such-category' })).toEqual([])
  })

  it('anon_reads_use_explicit_columns', async () => {
    const db = anonDb()
    const [match] = await listResults(db)
    const full = await getMatch(db, match.id)
    expect(full.ground?.name).toBe('Main Oval')

    const card = await getScorecard(db, match.id)
    expect(card.innings.length).toBe(2)
    expect(card.batting.length).toBeGreaterThan(0)
    expect(card.bowling.length).toBeGreaterThan(0)
    expect(card.players.length).toBeGreaterThan(0)
    for (const i of card.innings) {
      expect(i).not.toHaveProperty('commentary')
      expect(i).not.toHaveProperty('end_reason')
    }

    const balls = await getMatchBalls(db, match.id)
    expect(balls.length).toBeGreaterThan(0)
    for (const b of balls) {
      expect(b).not.toHaveProperty('commentary')
      expect(b).not.toHaveProperty('fielder_substitute_name')
    }
    for (const inn of card.innings) {
      const seqs = balls.filter((b) => b.innings_id === inn.id).map((b) => b.sequence_number)
      expect(seqs.length).toBeGreaterThan(0)
      expect(seqs).toEqual([...seqs].sort((a, b) => a - b))
    }

    const live = await listLiveMatches(db)
    expect(Array.isArray(live)).toBe(true)
  })

  it('getMatch_unknown_is_not_found', async () => {
    await expect(getMatch(anonDb(), '00000000-0000-0000-0000-000000000000')).rejects.toSatisfy((e) => isDbError(e, 'NOT_FOUND'))
  })

  it('count_wins_uses_result_type', async () => {
    const { count } = await serviceDb().from('matches').select('id', { count: 'exact', head: true }).eq('result_type', 'win')
    expect(await countWins(anonDb())).toBe(count)
    expect(await countWins(anonDb(), '00000000-0000-0000-0000-000000000000')).toBe(0)
  })

  it('coach_creates_fixture', async () => {
    const coach = await signInAs('coach')
    const input = await fixtureInput()
    const created = await createFixture(coach, input)
    try {
      expect(created.status).toBe('upcoming')
      const updated = await updateFixture(coach, created.id, { overs_per_innings: 30 })
      expect(updated.overs_per_innings).toBe(30)
      await expect(deleteFixture(coach, created.id)).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    } finally {
      await deleteFixture(await signInAs('admin'), created.id)
    }
    await expect(getMatch(anonDb(), created.id)).rejects.toSatisfy((e) => isDbError(e, 'NOT_FOUND'))
  })

  it('scorer_cannot_create_fixture', async () => {
    await expect(createFixture(await signInAs('scorer'), await fixtureInput()))
      .rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })

  it('subscribeMatch_wires_three_tables_and_unsubscribes', () => {
    const handlers: Array<{ table: string; filter: string }> = []
    const channel: any = {
      on: vi.fn((_t: string, cfg: any) => { handlers.push({ table: cfg.table, filter: cfg.filter }); return channel }),
      subscribe: vi.fn(() => channel),
    }
    const db: any = { channel: vi.fn(() => channel), removeChannel: vi.fn() }
    const off = subscribeMatch(db, 'm1', () => {})
    expect(db.channel).toHaveBeenCalledTimes(1)
    expect(handlers).toEqual([
      { table: 'matches', filter: 'id=eq.m1' },
      { table: 'innings', filter: 'match_id=eq.m1' },
      { table: 'ball_events', filter: 'match_id=eq.m1' },
      { table: 'ball_events', filter: undefined }, // unfiltered DELETE: undo must reach viewers
    ])
    expect(channel.subscribe).toHaveBeenCalled()
    off()
    expect(db.removeChannel).toHaveBeenCalledWith(channel)
  })

  it('subscribeMatch_twice_uses_distinct_topics_and_independent_unsubscribe', () => {
    const channels: any[] = []
    const db: any = {
      channel: vi.fn((topic: string) => {
        const ch: any = { topic, on: vi.fn(() => ch), subscribe: vi.fn(() => ch) }
        channels.push(ch)
        return ch
      }),
      removeChannel: vi.fn(),
    }
    const off1 = subscribeMatch(db, 'm1', () => {})
    const off2 = subscribeMatch(db, 'm1', () => {})
    expect(channels).toHaveLength(2)
    expect(channels[0].topic).not.toBe(channels[1].topic)
    off1()
    expect(db.removeChannel).toHaveBeenCalledTimes(1)
    expect(db.removeChannel).toHaveBeenCalledWith(channels[0])
    expect(db.removeChannel).not.toHaveBeenCalledWith(channels[1])
    off2()
    expect(db.removeChannel).toHaveBeenCalledWith(channels[1])
  })
})
