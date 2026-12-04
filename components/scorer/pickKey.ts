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

/** Trims and collapses inner whitespace ('Mary  Ann ' → 'Mary Ann'). */
export function cleanName(s: string): string {
  return s.trim().replace(/\s+/g, ' ')
}

/** Captain / keeper mark on a setup list row: shown as (C) / (†), read out to screen readers as words. */
export type Mark = 'captain' | 'keeper' | 'both' | 'twelfth'
export const MARK_TEXT: Record<Mark, string> = { captain: '(C)', keeper: '(†)', both: '(C) (†)', twelfth: '(12th)' }
export const MARK_SPOKEN: Record<Mark, string> = { captain: 'Captain', keeper: 'Keeper', both: 'Captain and keeper', twelfth: '12th man' }
