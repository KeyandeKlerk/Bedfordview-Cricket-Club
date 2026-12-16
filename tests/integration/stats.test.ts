import { describe, it, expect } from 'vitest'
import { anonDb, serviceDb } from './helpers'
import * as stats from '@/lib/db/stats'

async function setAnalytics(on: boolean) {
  const svc = serviceDb()
  const { data } = await svc.from('club_entitlements').select('features').single()
  const prev = (data?.features ?? {}) as Record<string, unknown>
  const { error } = await svc.from('club_entitlements').update({ features: { ...prev, analytics: on } }).not('features', 'is', null)
  if (error) throw error
  return prev
}

describe('stats', () => {
  it('analytics_status_tri_state', async () => {
    const prev = await setAnalytics(true)
    try {
      expect(await stats.getAnalyticsStatus(anonDb())).toBe('on')
      await setAnalytics(false)
      expect(await stats.getAnalyticsStatus(anonDb())).toBe('unknown') // anon cannot tell off from no data
    } finally {
      const { error } = await serviceDb().from('club_entitlements').update({ features: prev as never }).not('features', 'is', null)
      if (error) throw error
    }
  })

  it('career_batting_has_seeded_players', async () => {
    const rows = await stats.careerBatting(anonDb())
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.some((r) => (r.total_runs ?? 0) > 0)).toBe(true)
    const one = await stats.careerBatting(anonDb(), { playerId: rows[0].player_id! })
    expect(one.every((r) => r.player_id === rows[0].player_id)).toBe(true)
  })

  it('season_and_competition_getters_filter', async () => {
    const db = anonDb()
    const seasonal = await stats.seasonBatting(db)
    expect(seasonal.length).toBeGreaterThan(0)
    expect(await stats.seasonBatting(db, { seasonId: '00000000-0000-0000-0000-000000000000' })).toEqual([])
    expect((await stats.competitionBatting(db)).length).toBeGreaterThan(0)
    // null = matches without a competition (friendlies); never "no filter".
    expect((await stats.competitionBatting(db, { competitionId: null })).every((r) => r.competition_id === null)).toBe(true)
    expect((await stats.careerBowling(db)).length).toBeGreaterThan(0)
    expect((await stats.seasonBowling(db)).length).toBeGreaterThan(0)
    expect(Array.isArray(await stats.careerFielding(db))).toBe(true)
    expect(Array.isArray(await stats.seasonFielding(db))).toBe(true)
    expect(Array.isArray(await stats.competitionFielding(db))).toBe(true)
    expect(Array.isArray(await stats.competitionBowling(db))).toBe(true)
  })

  it('analytics_empty_when_feature_off', async () => {
    const db = anonDb()
    const prev = await setAnalytics(true)
    try {
      const on = await stats.matchups(db)
      expect(on.length).toBeGreaterThan(0)
      expect((await stats.phaseBatting(db)).length).toBeGreaterThan(0)
      expect((await stats.overScoring(db)).length).toBeGreaterThan(0)
      expect((await stats.bowlerOverConsistency(db)).length).toBeGreaterThan(0)
      expect(Array.isArray(await stats.bowlerWicketBreakdown(db))).toBe(true)
      expect(Array.isArray(await stats.fieldingMatchImpact(db))).toBe(true)
      await setAnalytics(false)
      for (const getter of [stats.overScoring, stats.bowlerWicketBreakdown, stats.bowlerOverConsistency, stats.matchups, stats.phaseBatting, stats.phaseBowling, stats.partnerships,
        stats.dismissals, stats.scoringIntent, stats.bowlingPairs]) {
        expect(await getter(db)).toEqual([])
      }
    } finally {
      const { error } = await serviceDb().from('club_entitlements').update({ features: prev as never }).not('features', 'is', null)
      if (error) throw error
    }
  })
})
