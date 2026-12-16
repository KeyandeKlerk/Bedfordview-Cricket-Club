import { parseBands, type AgeBand } from '@/lib/age-groups'
import { unwrap } from './errors'
import type { Db } from './types'

export type PlayerAgeGroup = { player_id: string; age_group: string | null; age_group_rank: number | null; flag_mismatch: boolean | null }

export type AgeSettings = { bands: AgeBand[]; cutoffMonth: number; cutoffDay: number }

/** Staff read of the club's age-group rules (anon cannot read them). */
export async function getAgeSettings(db: Db): Promise<AgeSettings> {
  const r = unwrap(await db.from('club_settings').select('age_bands, age_cutoff_month, age_cutoff_day').single())
  return { bands: parseBands(r.age_bands), cutoffMonth: r.age_cutoff_month, cutoffDay: r.age_cutoff_day }
}

/**
 * Age groups for every player the caller may read a DOB for (coach/admin: all with a DOB; a guardian: their children).
 * No DOB or age is returned. Players without a DOB are simply absent from the map.
 */
export async function listPlayerAgeGroups(db: Db): Promise<Map<string, PlayerAgeGroup>> {
  const out = new Map<string, PlayerAgeGroup>()
  for (let page = 0; page < 50; page++) {
    const rows = unwrap(await db.from('player_age_groups').select('*').order('player_id').range(page * 1000, page * 1000 + 999)) as unknown as PlayerAgeGroup[]
    for (const r of rows) out.set(r.player_id, r)
    if (rows.length < 1000) break
  }
  return out
}
