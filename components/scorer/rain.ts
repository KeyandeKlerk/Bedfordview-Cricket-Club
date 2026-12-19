// Rain or bad light (redesign §6.9): pure helpers for RainSheet. Uses lib/cricket's DLS table, never changes it.
import { dlsTarget } from '@/lib/cricket/dls'

/** "Reiger Park are 61/2 after 8.0 overs, chasing 169" (no "chasing" in the first innings). */
export function rainContext(o: { battingName: string; runs: number; wickets: number; overs: string; target: number | null }): string {
  return `${o.battingName} are ${o.runs}/${o.wickets} after ${o.overs} overs${o.target != null ? `, chasing ${o.target}` : ''}`
}

/**
 * Overs the side batting second must have faced for a result by DLS: the club default mirrors the ICC playing
 * conditions (5 overs in a 20-over match, 20 in a 50-over match): all of a short match, 5 up to 20 overs, else 40%.
 */
export function minOversForResult(oversPerInnings: number): number {
  if (oversPerInnings <= 5) return oversPerInnings
  if (oversPerInnings <= 20) return 5
  return Math.ceil(oversPerInnings * 0.4)
}

/** The DLS target after `legalBalls` of the chase (par + 1): what the chase needed to have reached when play stopped. */
export function stoppedTarget(team1Score: number, team1Overs: number, legalBalls: number): number {
  return dlsTarget(team1Score, team1Overs, legalBalls / 6)
}
