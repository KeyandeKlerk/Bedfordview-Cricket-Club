import type { MatchPlayer } from '@/lib/cricket/types'

/**
 * A stable key for a player in a setup draft (draft ids change with batting order): our players by player id, listed
 * opposition players by list id, typed opposition players by their name (case-insensitive).
 */
export function pickKey(p: Pick<MatchPlayer, 'player_id' | 'opposition_player_id' | 'opposition_name'>): string {
  return p.player_id ?? p.opposition_player_id ?? `n:${(p.opposition_name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()}`
}

/** Alphabetical by first name, then surname (case-insensitive). */
export function byFirstName(a: { first: string; last: string }, b: { first: string; last: string }): number {
  return a.first.localeCompare(b.first, undefined, { sensitivity: 'base' })
    || a.last.localeCompare(b.last, undefined, { sensitivity: 'base' })
}
