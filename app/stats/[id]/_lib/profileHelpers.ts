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
