import type { InningsState } from './types'

export interface EffectivePositions {
  effectiveStrikerId: string | null
  effectiveNonStrikerId: string | null
  effectiveBowlerId: string | null
  needsNewBatter: boolean
  needsNewBowler: boolean
}

export interface PositionInputs {
  state: Pick<InningsState, 'currentStrikerId' | 'currentNonStrikerId' | 'currentBowlerId' | 'legalBalls'> & { currentOverLegalBalls?: number }
  ballCount: number
  pendingNewBatterId: string | null
  pendingNewBowlerId: string | null
  opener1: string | null
  opener2: string | null
  openingBowler: string | null
  /** The innings has reached its natural end (all out, overs up, target reached): nothing more to pick. */
  inningsOver?: boolean
  /** Last man stands with one batter left (engine `loneBatter`): they keep strike, the partner is a placeholder. */
  loneBatter?: { batterId: string; partnerId: string } | null
}

/**
 * Pure derivation of effective player positions from innings state + pending selections.
 *
 * Extracted from ScorerShell so this critical fallback logic can be unit-tested,
 * including the page-reload scenario where opener1/opener2 are null.
 *
 * Slot assignment after a wicket:
 *   - striker null + non-striker present  → pendingNewBatterId fills striker slot
 *   - non-striker null + striker present  → pendingNewBatterId fills non-striker slot
 *   - before any balls                     → opener1/opener2 fill empty slots (never afterwards)
 */
export function deriveEffectivePositions({
  state,
  ballCount,
  pendingNewBatterId,
  pendingNewBowlerId,
  opener1,
  opener2,
  openingBowler,
  inningsOver = false,
  loneBatter = null,
}: PositionInputs): EffectivePositions {
  const effectiveBowlerId = pendingNewBowlerId ?? state.currentBowlerId ?? openingBowler
  const needsNewBowler = !inningsOver && overJustEnded(state, ballCount) && pendingNewBowlerId === null

  if (loneBatter) {
    return {
      effectiveStrikerId: loneBatter.batterId,
      effectiveNonStrikerId: loneBatter.partnerId,
      effectiveBowlerId,
      needsNewBatter: false,
      needsNewBowler,
    }
  }

  // The openers only fill the slots before the first ball. Afterwards an empty slot means a dismissed batter awaiting a
  // replacement, and falling back to an opener would show a batter who is already out (e.g. after a reload).
  const preBall = ballCount === 0
  const effectiveStrikerId =
    state.currentStrikerId ??
    (state.currentNonStrikerId !== null ? pendingNewBatterId : null) ??
    (preBall ? opener1 : null)

  const effectiveNonStrikerId =
    state.currentNonStrikerId ??
    (state.currentStrikerId !== null ? pendingNewBatterId : null) ??
    (preBall ? opener2 : null)

  const needsNewBatter =
    !inningsOver &&
    ballCount > 0 &&
    pendingNewBatterId === null &&
    (state.currentStrikerId === null || state.currentNonStrikerId === null)

  return {
    effectiveStrikerId,
    effectiveNonStrikerId,
    effectiveBowlerId,
    needsNewBatter,
    needsNewBowler,
  }
}

/** The over just ended: a multiple of six legal balls and the current over holds exactly six of them. */
function overJustEnded(state: PositionInputs['state'], ballCount: number): boolean {
  // currentOverLegalBalls defaults to 6 when absent (callers that don't track it); after a wide/no-ball starts
  // the new over it is 0.
  const overLegal = state.currentOverLegalBalls ?? 6
  return ballCount > 0 && state.legalBalls > 0 && state.legalBalls % 6 === 0 && overLegal === 6
}
