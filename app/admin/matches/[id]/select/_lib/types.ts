import type { MatchWithRefs } from '@/lib/db/cricket'

export type Match = MatchWithRefs

export interface Player {
  id: string
  first_name: string
  last_name: string
  batting_style: string | null
  bowling_style: string | null
  is_junior: boolean
  // age group from the date of birth (null when none is on record)
  age_group: string | null
  age_rank: number | null
  over_age: boolean
  // merged from availability
  avail_status: 'available' | 'tentative' | 'unavailable' | 'no_response'
  avail_note: string | null
  // membership
  is_member: boolean
  // selection state
  selected: boolean
  announced: boolean
  withdrawn: boolean
  position: number | null
  override_reason: string | null
}

export const AVAIL_ORDER: Record<string, number> = {
  available: 0,
  tentative: 1,
  no_response: 2,
  unavailable: 3,
}

export function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  })
}

export function styleInfo(p: Player): string {
  const parts: string[] = []
  if (p.batting_style) parts.push(p.batting_style)
  if (p.bowling_style) parts.push(p.bowling_style)
  return parts.join(' · ')
}
