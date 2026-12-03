import { isBowlerWicket, isNonDelivery } from './engine'
import type { BallEvent } from './types'

/**
 * Bowlers who took a hat-trick in this innings (P2-25): wickets credited to the bowler on three of their own
 * consecutive deliveries, across overs (another bowler's over in between does not break it). A wide or no-ball
 * by the same bowler in between is a delivery and breaks the sequence; non-deliveries (penalties, retirements)
 * are not deliveries and are skipped.
 *
 * @param balls - the innings' balls in sequence order
 */
export function detectHatTricks(balls: BallEvent[]): Set<string> {
  const streak = new Map<string, number>()
  const hatTricks = new Set<string>()
  for (const b of balls) {
    if (isNonDelivery(b)) continue
    const n = isBowlerWicket(b.dismissal_type) ? (streak.get(b.bowler_id) ?? 0) + 1 : 0
    streak.set(b.bowler_id, n)
    if (n >= 3) hatTricks.add(b.bowler_id)
  }
  return hatTricks
}
