// lib/age-groups.ts — TS mirror of private.age_group / age_group_rank / age_cutoff (P4-15). The database is the source of
// truth: lists read the derived group from `player_age_groups`; this mirror serves the settings form (preview, validation)
// and the selection page's over-age comparison. lib/__tests__/age-groups.test.ts holds the same cases as
// supabase/tests/database/310_age_groups_safeguarding.test.sql.

export type AgeBand = { label: string; under: number }
export const SENIOR = 'Senior'

export const DEFAULT_AGE_BANDS: AgeBand[] = [
  { label: 'U9', under: 9 }, { label: 'U11', under: 11 }, { label: 'U13', under: 13 },
  { label: 'U15', under: 15 }, { label: 'U17', under: 17 }, { label: 'U19', under: 19 },
]

/** Whole years on `on` (a birthday on that day counts). Dates are 'YYYY-MM-DD'. Leap-day births turn on 1 March in common years. */
export function ageOn(dob: string, on: string): number {
  const [by, bm, bd] = dob.split('-').map(Number)
  const [oy, om, od] = on.split('-').map(Number)
  let years = oy - by
  if (om < bm || (om === bm && od < bd)) years -= 1
  return years
}

/** The band whose `under` the age is below; SENIOR beyond the last. A DOB after the cutoff is the youngest band. */
export function ageGroupFor(dob: string | null, cutoff: string, bands: AgeBand[]): string | null {
  if (!dob) return null
  const age = ageOn(dob, cutoff)
  return bands.find((b) => age < b.under)?.label ?? SENIOR
}

/** 0-based position (SENIOR = band count); null for an unknown label. */
export function ageGroupRank(label: string | null | undefined, bands: AgeBand[]): number | null {
  if (!label) return null
  if (label === SENIOR) return bands.length
  const i = bands.findIndex((b) => b.label === label)
  return i < 0 ? null : i
}

/** The latest month/day on or before the season start. */
export function ageCutoff(seasonStart: string, month: number, day: number): string {
  const y = Number(seasonStart.slice(0, 4))
  const p = (n: number) => String(n).padStart(2, '0')
  const same = `${y}-${p(month)}-${p(day)}`
  return same <= seasonStart ? same : `${y - 1}-${p(month)}-${p(day)}`
}

/** True when the player's group is older than the competition's. Unknown on either side = not over-age. */
export function isOverAge(playerRank: number | null | undefined, competitionGroup: string | null | undefined, bands: AgeBand[]): boolean {
  const comp = ageGroupRank(competitionGroup, bands)
  return comp !== null && playerRank !== null && playerRank !== undefined && playerRank > comp
}

/** Same rules as private.valid_age_bands; returns an error message, or null when fine. */
export function validateBands(bands: AgeBand[]): string | null {
  if (bands.length < 1 || bands.length > 10) return 'Add between 1 and 10 age groups.'
  let prev = 0
  const seen = new Set<string>()
  for (const b of bands) {
    const label = b.label.trim()
    if (label.length < 1 || label.length > 12) return 'Age group names are 1 to 12 characters.'
    if (label.toLowerCase() === 'senior') return '"Senior" is added automatically.'
    if (seen.has(label.toLowerCase())) return 'Age group names must be different.'
    if (!Number.isInteger(b.under) || b.under < 2 || b.under > 30) return 'Each age limit is a whole number from 2 to 30.'
    if (b.under <= prev) return 'List age groups from youngest to oldest.'
    prev = b.under
    seen.add(label.toLowerCase())
  }
  return null
}

/** Parses the settings jsonb defensively (anything malformed falls back to the default set). */
export function parseBands(v: unknown): AgeBand[] {
  if (!Array.isArray(v)) return DEFAULT_AGE_BANDS
  const out = v.flatMap((x) => (x && typeof x === 'object' && typeof (x as AgeBand).label === 'string' && typeof (x as AgeBand).under === 'number' ? [{ label: (x as AgeBand).label, under: (x as AgeBand).under }] : []))
  return out.length ? out : DEFAULT_AGE_BANDS
}
