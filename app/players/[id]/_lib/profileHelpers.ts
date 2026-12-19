export const PHASE_LABEL: Record<string, string> = {
  powerplay: 'Powerplay (overs 1–6)',
  middle: 'Middle (7–15)',
  death: 'Death (16+)',
}

/** Sum the per-(season, category) phase rows into one row per phase, honouring the category pill. */
export function foldPhases(rows: any[], category: 'all' | 'senior' | 'junior', keys: string[]): any[] {
  const out = new Map<string, any>()
  for (const r of rows) {
    if (category !== 'all' && r.team_category !== category) continue
    const acc = out.get(r.phase) ?? { phase: r.phase, ...Object.fromEntries(keys.map(k => [k, 0])) }
    for (const k of keys) acc[k] += Number(r[k] ?? 0)
    out.set(r.phase, acc)
  }
  return ['powerplay', 'middle', 'death'].map(ph => out.get(ph)).filter(Boolean)
}

/** Adds each season's name and puts the rows newest season first (the stats views sort by runs or wickets). */
export function withSeasons<T extends { season_id: string | null }>(
  rows: T[], seasons: { id: string; name: string; start_date: string }[],
): (T & { seasons: { name: string } })[] {
  const byId = new Map(seasons.map(s => [s.id, s]))
  const start = (r: T) => byId.get(r.season_id ?? '')?.start_date ?? ''
  return [...rows]
    .sort((a, b) => start(b).localeCompare(start(a)))
    .map(r => ({ ...r, seasons: { name: byId.get(r.season_id ?? '')?.name ?? '' } }))
}

/** Points for the runs-per-season chart: oldest season first, senior and junior runs of one season added together. */
export function runsPerSeason(
  newestFirst: { season_id: string | null; total_runs: number | null; seasons?: { name: string } | null }[],
): { season: string; value: number }[] {
  const out = new Map<string, { season: string; value: number }>()
  for (const r of [...newestFirst].reverse()) {
    const id = r.season_id ?? ''
    const point = out.get(id) ?? { season: r.seasons?.name || id, value: 0 }
    point.value += Number(r.total_runs ?? 0)
    out.set(id, point)
  }
  return [...out.values()]
}
