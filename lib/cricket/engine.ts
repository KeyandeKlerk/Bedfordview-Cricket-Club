import type {
  BallEvent,
  BatterStats,
  BowlerStats,
  InningsState,
  Partnership,
  DismissalType,
  MatchResult,
} from './types'

// ── PRIMITIVE HELPERS ─────────────────────────────────────────────────────────
// Per-ball rules mirror the server's rule functions (supabase/migrations/…000400_cricket.sql); parity is pinned by
// lib/cricket/__tests__/rules-parity.test.ts against supabase/tests/fixtures/cricket_rules.json.

/** Dismissals recorded as non-delivery events (no ball bowled). */
export const NON_DELIVERY_DISMISSALS: readonly DismissalType[] = ['retired_hurt', 'retired_out', 'timed_out']

export function isWideOrNoBall(ball: BallEvent): boolean {
  return ball.extras_type === 'wide' || ball.extras_type === 'no_ball'
}

/**
 * Penalty, retirement and timed-out events are not deliveries: they never count as a ball, are never faced and
 * never rotate the strike. Server rows carry `is_non_delivery`; a ball built on the client derives it.
 */
export function isNonDelivery(ball: Pick<BallEvent, 'extras_type' | 'dismissal_type' | 'is_non_delivery'>): boolean {
  if (ball.is_non_delivery != null) return ball.is_non_delivery
  return ball.extras_type === 'penalty' || (ball.dismissal_type != null && NON_DELIVERY_DISMISSALS.includes(ball.dismissal_type))
}

/** Counts towards the over's six balls (private.is_legal_delivery). */
export function isLegalDelivery(ball: BallEvent): boolean {
  return !isNonDelivery(ball) && ball.extras_type !== 'wide' && ball.extras_type !== 'no_ball' && ball.extras_type !== 'penalty'
}

/** The batter faced it: every delivery except wides (private.counts_as_ball_faced). */
export function countsAsBallFaced(ball: BallEvent): boolean {
  return !isNonDelivery(ball) && ball.extras_type !== 'wide' && ball.extras_type !== 'penalty'
}

/** A wicket for the batting side: every dismissal except retired hurt (private.is_team_wicket). */
export function isTeamWicket(dismissal: DismissalType | null | undefined): boolean {
  return dismissal != null && dismissal !== 'retired_hurt'
}

const BOWLER_WICKET_TYPES: readonly DismissalType[] = ['bowled', 'caught', 'lbw', 'stumped', 'hit_wicket']

/** Credited to the bowler (private.is_bowler_wicket). */
export function isBowlerWicket(dismissal: DismissalType | null | undefined): boolean {
  return dismissal != null && BOWLER_WICKET_TYPES.includes(dismissal)
}

/** Total runs added to the innings score on this ball */
export function totalBallRuns(ball: BallEvent): number {
  return ball.runs_off_bat + ball.extras_runs
}

/**
 * Runs charged to the bowler (private.bowler_runs): bat runs, wides and no-ball extras. Byes, leg-byes and
 * penalty runs are not charged; on a no-ball whose runs were byes/leg-byes only the 1-run no-ball is.
 */
export function bowlerRuns(ball: BallEvent): number {
  if (ball.extras_type === 'penalty') return 0
  if (ball.extras_type === 'bye' || ball.extras_type === 'leg_bye') return ball.runs_off_bat
  if (ball.extras_type === 'no_ball' && (ball.noball_runs_type === 'bye' || ball.noball_runs_type === 'leg_bye')) {
    return ball.runs_off_bat + Math.min(ball.extras_runs, 1)
  }
  return ball.runs_off_bat + ball.extras_runs
}

/** Spoils a maiden (private.breaks_maiden; MCC Laws: byes and leg-byes do not). */
export function breaksMaiden(ball: BallEvent): boolean {
  return ball.runs_off_bat > 0 || ball.extras_type === 'wide' || ball.extras_type === 'no_ball'
}

/**
 * Runs the batters physically ran (or the boundary), which decide crossing: not the 1-run wide/no-ball
 * penalty, not penalty runs, nothing on a non-delivery.
 */
export function physicalRuns(ball: BallEvent): number {
  if (isNonDelivery(ball) || ball.extras_type === 'penalty') return 0
  if (ball.extras_type === 'wide') return Math.max(0, ball.extras_runs - 1)
  if (ball.extras_type === 'no_ball') return ball.runs_off_bat + Math.max(0, ball.extras_runs - 1)
  return ball.runs_off_bat + ball.extras_runs
}

/** Who can bat: the batting side's size (non-substitute match players) and the match's last-man-stands rule. */
export interface InningsRules {
  /** Players in the batting side (short sides allowed); defaults to 11. */
  sideSize?: number
  lastManStands?: boolean
}

/** Team wickets at which the side is all out (server: side_size - 1, or side_size with last man stands). */
export function allOutWickets(rules: InningsRules = {}): number {
  return (rules.sideSize ?? 11) - (rules.lastManStands ? 0 : 1)
}

/**
 * Returns true when the innings has reached a natural conclusion: target reached, all out (by side size and
 * last man stands), or all allocated overs bowled.
 *
 * A false result does NOT prevent the scorer from manually ending the innings
 * (declare / weather / forfeit). It only signals that a confirmation prompt
 * should be shown before ending early.
 */
export function isNaturalEnd(
  state: InningsState, oversPerInnings: number, target?: number | null, rules: InningsRules = {},
): boolean {
  if (target != null && state.totalRuns >= target) return true
  return state.wickets >= allOutWickets(rules) || state.legalBalls >= oversPerInnings * 6
}

/**
 * Last man stands with one batter left: that batter and the departed partner (recorded as the non-striker
 * placeholder, as the server expects). Null otherwise.
 */
export function loneBatter(
  state: Pick<InningsState, 'wickets' | 'batterStats' | 'fallOfWickets' | 'currentStrikerId' | 'currentNonStrikerId'>,
  rules: InningsRules,
): { batterId: string; partnerId: string } | null {
  if (!rules.lastManStands || rules.sideSize == null || state.wickets !== rules.sideSize - 1) return null
  const notOut = (id: string | null) => id != null && !state.batterStats[id]?.isOut
  const batterId = notOut(state.currentStrikerId) ? state.currentStrikerId : notOut(state.currentNonStrikerId) ? state.currentNonStrikerId : null
  const partnerId = state.fallOfWickets[state.fallOfWickets.length - 1]?.matchPlayerId ?? null
  return batterId && partnerId ? { batterId, partnerId } : null
}

/**
 * Derives the match result from two completed innings states.
 *
 * target = inn1.totalRuns + 1 (team2 must EXCEED inn1 to win)
 *
 * - If inn2 has not yet reached a natural end → in_progress
 * - inn2.totalRuns >= target → team2 wins by (10 - inn2.wickets) wickets
 * - inn2.totalRuns === inn1.totalRuns → tie
 * - inn2.totalRuns < inn1.totalRuns → team1 wins by (inn1 - inn2) runs
 */
export function computeMatchResult(
  inn1: InningsState,
  inn2: InningsState,
  oversPerInnings: number
): MatchResult {
  const target = inn1.totalRuns + 1

  if (!isNaturalEnd(inn2, oversPerInnings, target)) {
    return { status: 'in_progress', winner: null, marginRuns: null, marginWickets: null }
  }

  if (inn2.totalRuns >= target) {
    return { status: 'complete', winner: 'team2', marginRuns: null, marginWickets: 10 - inn2.wickets }
  }

  if (inn2.totalRuns === inn1.totalRuns) {
    return { status: 'complete', winner: 'tie', marginRuns: null, marginWickets: null }
  }

  return { status: 'complete', winner: 'team1', marginRuns: inn1.totalRuns - inn2.totalRuns, marginWickets: null }
}

export function oversDisplay(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
}

/**
 * Produces a human-readable match result string from our club's perspective.
 * e.g. "LDCC won by 20 runs" / "LDCC lost by 6 wickets" / "Match tied"
 *
 * @param inn1Runs      - first innings total runs
 * @param inn2Runs      - second innings total runs
 * @param inn2Wickets   - wickets fallen in second innings
 * @param bccBattedSecond - true if our club was the chasing side
 * @param ourName       - our club's display name (club_settings.short_name)
 */
export function deriveResultText(
  inn1Runs: number,
  inn2Runs: number,
  inn2Wickets: number,
  bccBattedSecond: boolean,
  ourName = 'Our team',
): string {
  const target = inn1Runs + 1
  if (inn2Runs >= target) {
    const w = 10 - inn2Wickets
    return bccBattedSecond
      ? `${ourName} won by ${w} wicket${w !== 1 ? 's' : ''}`
      : `${ourName} lost by ${w} wicket${w !== 1 ? 's' : ''}`
  }
  if (inn2Runs === inn1Runs) return 'Match tied'
  const r = inn1Runs - inn2Runs
  return bccBattedSecond
    ? `${ourName} lost by ${r} run${r !== 1 ? 's' : ''}`
    : `${ourName} won by ${r} run${r !== 1 ? 's' : ''}`
}

// ── STRIKE ROTATION ───────────────────────────────────────────────────────────

/**
 * After a ball is bowled, determine who should be striker for the NEXT ball.
 *
 * Rules:
 * - If odd total runs: batters cross (swap)
 * - At end of over (legalBallsAfterThisBall % 6 === 0): swap regardless
 * - These are applied sequentially, so end-of-over + odd runs = double swap = net cancel
 *
 * @param ball - the ball just bowled
 * @param legalBallsAfterThisBall - total legal deliveries INCLUDING this one
 * @param currentBatterId - striker on this ball (match_players.id)
 * @param nonStrikerId - non-striker on this ball (match_players.id)
 */
export function computeStrikeAfterBall(
  ball: BallEvent,
  legalBallsAfterThisBall: number,
  currentBatterId: string,
  nonStrikerId: string
): { striker: string; nonStriker: string } {
  // Only a legal delivery can complete an over: a wide/no-ball/non-delivery after the sixth ball must not swap again.
  const isEndOfOver = isLegalDelivery(ball) && legalBallsAfterThisBall > 0 && legalBallsAfterThisBall % 6 === 0

  // Physical runs decide crossing — not the 1-run wide/no-ball penalty, penalty runs or non-deliveries.
  const crossForRuns = physicalRuns(ball) % 2 === 1

  // Apply crossing-for-runs first, then end-of-over swap
  let striker    = currentBatterId
  let nonStriker = nonStrikerId

  if (crossForRuns) {
    ;[striker, nonStriker] = [nonStriker, striker]
  }
  if (isEndOfOver) {
    ;[striker, nonStriker] = [nonStriker, striker]
  }

  return { striker, nonStriker }
}

/** Dismissals that can fall at either end (server `either_end`); every other dismissal is the striker's. */
export const EITHER_END_DISMISSALS: readonly DismissalType[] = ['run_out', 'obstructing_field', 'retired_hurt', 'retired_out', 'timed_out']

export type BatterSlotUpdate = { id: string; batter_id: string; non_striker_id: string }

/**
 * After correcting a ball, recomputes who was batter / non-striker on every later ball (P2-8).
 *
 * - Strike follows the same rules as live scoring (`computeStrikeAfterBall`).
 * - After a dismissal the incoming batter (read from the next stored ball) takes the dismissed batter's slot,
 *   so a dismissed batter never comes back. With nobody to come in (last man stands) the lone batter keeps
 *   strike and the departed partner stays as the non-striker placeholder.
 * - If the new positions make a later dismissal impossible (a striker-only dismissal such as bowled would now
 *   fall on the non-striker, or the dismissed player is no longer at the crease), nothing is returned and
 *   `conflict` names that ball: the scorer must correct it too (all-or-nothing, the server would reject it).
 *
 * Pass `balls` with the corrected ball already carrying its new values.
 */
export function recomputeBatterSequence(
  balls: BallEvent[],
  correctedIndex: number,
): { updates: BatterSlotUpdate[]; conflict: { ballId: string; reason: string } | null } {
  const updates: BatterSlotUpdate[] = []
  if (correctedIndex < 0 || correctedIndex >= balls.length) return { updates, conflict: null }

  let legalCount = 0
  for (let i = 0; i < correctedIndex; i++) if (isLegalDelivery(balls[i])) legalCount++

  let striker = balls[correctedIndex].batter_id
  let nonStriker = balls[correctedIndex].non_striker_id

  for (let i = correctedIndex; i < balls.length; i++) {
    const ball = balls[i]
    if (i > correctedIndex) {
      // Positions agree with what is stored: everything after is unchanged too.
      if (ball.batter_id === striker && ball.non_striker_id === nonStriker) break
      updates.push({ id: ball.id, batter_id: striker, non_striker_id: nonStriker })
    }

    const out = ball.dismissed_player_id
    if (out && ball.dismissal_type) {
      const valid = out === striker || (EITHER_END_DISMISSALS.includes(ball.dismissal_type) && out === nonStriker)
      if (!valid) {
        const who = out === nonStriker ? 'the non-striker' : 'a batter no longer at the crease'
        return {
          updates: [],
          conflict: { ballId: ball.id, reason: `This correction changes who was on strike: the ${ball.dismissal_type.replace(/_/g, ' ')} on a later ball would now be of ${who}. Correct that ball too.` },
        }
      }
    }

    if (isLegalDelivery(ball)) legalCount++
    ;({ striker, nonStriker } = computeStrikeAfterBall(ball, legalCount, striker, nonStriker))

    if (out && ball.dismissal_type) {
      const survivor = striker === out ? nonStriker : striker
      const next = balls[i + 1]
      if (!next) break
      const incoming = [next.batter_id, next.non_striker_id].find(id => id !== survivor && id !== out)
      if (incoming) {
        if (striker === out) striker = incoming
        else nonStriker = incoming
      } else {
        // Nobody came in: last man stands — the lone batter faces, the partner is the placeholder.
        striker = survivor
        nonStriker = out
      }
    }
  }

  return { updates, conflict: null }
}

// ── FULL INNINGS STATE ────────────────────────────────────────────────────────

function makeBatterStats(matchPlayerId: string, name: string): BatterStats {
  return {
    matchPlayerId,
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isStriker: false,
    isOut: false,
    dismissalType: null,
    dismissalText: null,
    dismissalBowlerId: null,
    dismissalFielderId: null,
    dismissalFielderSubName: null,
    dismissalFielder2Id: null,
    dismissalFielder2SubName: null,
    battingPosition: null,
  }
}

function makeBowlerStats(matchPlayerId: string, name: string): BowlerStats {
  return {
    matchPlayerId,
    name,
    overs: '0.0',
    legalBalls: 0,
    runs: 0,
    wickets: 0,
    economy: 0,
    wides: 0,
    noBalls: 0,
    maidens: 0,
  }
}

/**
 * Pure function — recomputes full innings state from the event log.
 *
 * @param balls       - all ball_events for this innings, ordered by sequence_number
 * @param playerNames - map from match_players.id → display name
 * @param opts.bonusRuns - innings.bonus_runs: penalty runs awarded to this side outside its deliveries
 *                         (award_penalty_runs); in the total and the penalty extras, as on the server
 */
export function computeInningsState(
  balls: BallEvent[],
  playerNames: Map<string, string>,
  opts: { bonusRuns?: number } = {},
): InningsState {
  const bonus = opts.bonusRuns ?? 0
  const name = (id: string) => playerNames.get(id) ?? id

  let nextBallIsFreeHit = false

  const empty: InningsState = {
    inningsId: null,
    inningsNumber: 1,
    battingSide: 'home',
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    oversDisplay: '0.0',
    extras: { wide: 0, no_ball: 0, bye: 0, leg_bye: 0, penalty: 0, total: 0 },
    batterStats: {},
    bowlerStats: {},
    currentStrikerId: null,
    currentNonStrikerId: null,
    currentBowlerId: null,
    currentOverBalls: [],
    currentOverLegalBalls: 0,
    completedOvers: [],
    fallOfWickets: [],
    currentPartnership: null,
    nextBallIsFreeHit: false,
  }

  if (balls.length === 0) {
    if (!bonus) return empty
    return { ...empty, totalRuns: bonus, extras: { ...empty.extras, penalty: bonus, total: bonus } }
  }

  const state: InningsState = {
    ...empty,
    inningsId: balls[0].innings_id,
    totalRuns: bonus,
    extras: { wide: 0, no_ball: 0, bye: 0, leg_bye: 0, penalty: bonus, total: bonus },
    batterStats: {},
    bowlerStats: {},
    completedOvers: [],
    fallOfWickets: [],
  }

  // Group balls by over_number for maiden + currentOverBalls calculations
  const ballsByOver = new Map<number, BallEvent[]>()
  let lastWicketBallIndex = -1

  // ── Main processing loop ──────────────────────────────────────
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i]
    const legal = isLegalDelivery(ball)

    // Totals — fielding-side penalty runs are not credited to the batting innings
    const countForBatting = !(ball.extras_type === 'penalty' && ball.penalty_to_fielding)
    if (countForBatting) state.totalRuns += totalBallRuns(ball)
    if (legal) state.legalBalls++

    // Extras
    if (ball.extras_type) {
      if (ball.extras_type === 'penalty' && ball.penalty_to_fielding) {
        // Fielding-side penalty: runs go to opponent's innings — not counted here
      } else {
        const key = ball.extras_type as keyof typeof state.extras
        if (key !== 'total') {
          state.extras[key] += ball.extras_runs
          state.extras.total += ball.extras_runs
        }
      }
    }

    // ── Batter stats ────────────────────────────────────────────
    const batterId = ball.batter_id
    if (!state.batterStats[batterId]) {
      state.batterStats[batterId] = makeBatterStats(batterId, name(batterId))
    }
    // Faced: every delivery except wides; never a non-delivery (penalty, retirement)
    if (countsAsBallFaced(ball)) {
      state.batterStats[batterId].balls++
    }
    // Bat runs (not for byes/leg-byes where runs_off_bat should be 0)
    state.batterStats[batterId].runs += ball.runs_off_bat
    if (ball.is_boundary_four) state.batterStats[batterId].fours++
    if (ball.is_boundary_six)  state.batterStats[batterId].sixes++

    // Ensure non-striker appears in batterStats too
    const nonStrikerId = ball.non_striker_id
    if (!state.batterStats[nonStrikerId]) {
      state.batterStats[nonStrikerId] = makeBatterStats(nonStrikerId, name(nonStrikerId))
    }

    // ── Bowler stats ────────────────────────────────────────────
    const bowlerId = ball.bowler_id
    if (!state.bowlerStats[bowlerId]) {
      state.bowlerStats[bowlerId] = makeBowlerStats(bowlerId, name(bowlerId))
    }
    if (legal) state.bowlerStats[bowlerId].legalBalls++
    state.bowlerStats[bowlerId].runs += bowlerRuns(ball)
    if (ball.extras_type === 'wide')    state.bowlerStats[bowlerId].wides++
    if (ball.extras_type === 'no_ball') state.bowlerStats[bowlerId].noBalls++

    // ── Over grouping ──────────────────────────────────────────
    // Derived like the server (over = legal balls before this one / 6), so queued balls whose over_number is
    // still a placeholder group correctly; a wide/non-delivery after the sixth ball opens the next over.
    const overIndex = Math.floor((state.legalBalls - (legal ? 1 : 0)) / 6)
    if (!ballsByOver.has(overIndex)) ballsByOver.set(overIndex, [])
    ballsByOver.get(overIndex)!.push(ball)

    // ── Dismissal ──────────────────────────────────────────────
    if (ball.dismissal_type && ball.dismissed_player_id) {
      const dismissedId = ball.dismissed_player_id
      if (!state.batterStats[dismissedId]) {
        state.batterStats[dismissedId] = makeBatterStats(dismissedId, name(dismissedId))
      }
      state.batterStats[dismissedId].isOut                   = true
      state.batterStats[dismissedId].dismissalType           = ball.dismissal_type
      state.batterStats[dismissedId].dismissalText           = ball.commentary
      state.batterStats[dismissedId].dismissalBowlerId       = bowlerId
      state.batterStats[dismissedId].dismissalFielderId       = ball.fielder_id
      state.batterStats[dismissedId].dismissalFielderSubName  = ball.fielder_substitute_name
      state.batterStats[dismissedId].dismissalFielder2Id      = ball.fielder2_id ?? null
      state.batterStats[dismissedId].dismissalFielder2SubName = ball.fielder2_substitute_name ?? null

      // retired_hurt is NOT a real dismissal — the batter can return later, so
      // it must not increment the wicket count or produce a fall-of-wickets
      // entry. isOut stays false above via this same guard.
      if (!isTeamWicket(ball.dismissal_type)) {
        state.batterStats[dismissedId].isOut = false
      } else {
        state.wickets++
        if (isBowlerWicket(ball.dismissal_type)) {
          state.bowlerStats[bowlerId].wickets++
        }

        state.fallOfWickets.push({
          wicketNumber: state.wickets,
          runs: state.totalRuns,
          matchPlayerId: dismissedId,
          over: oversDisplay(state.legalBalls),
        })

        lastWicketBallIndex = i
      }
    }

    // Track free-hit state: set on no_ball, persist through non-legal (wide), clear on legal delivery
    if (ball.extras_type === 'no_ball') {
      nextBallIsFreeHit = true
    } else if (isLegalDelivery(ball)) {
      nextBallIsFreeHit = false
    }
    // Wide: leave nextBallIsFreeHit unchanged — free hit persists until next legal delivery
  }

  // ── Completed overs + currentOverBalls ────────────────────────
  const sortedOverNums = [...ballsByOver.keys()].sort((a, b) => a - b)

  for (const overNum of sortedOverNums) {
    const overBalls = ballsByOver.get(overNum)!
    const legalInOver = overBalls.filter(b => isLegalDelivery(b)).length
    if (legalInOver >= 6) {
      state.completedOvers.push(overBalls)
    }
  }

  // currentOverBalls = balls of the highest over_number present.
  // At an over boundary (last over complete, no balls of new over yet) this
  // naturally shows the completed over rather than an empty array (test 9).
  const lastOverNum = sortedOverNums[sortedOverNums.length - 1]
  state.currentOverBalls = ballsByOver.get(lastOverNum) ?? []
  state.currentOverLegalBalls = state.currentOverBalls.filter(b => isLegalDelivery(b)).length

  // ── Maidens (MCC Laws: byes / leg-byes / penalties do not spoil one) ──
  for (const [, overBalls] of ballsByOver) {
    if (overBalls.length === 0) continue
    const legalInOver = overBalls.filter(b => isLegalDelivery(b)).length
    if (legalInOver < 6) continue  // incomplete over cannot be a maiden

    const bowlerIdForOver = overBalls[0].bowler_id
    // In the (unusual) case the over was bowled by multiple bowlers, skip
    const allSameBowler = overBalls.every(b => b.bowler_id === bowlerIdForOver)
    if (!allSameBowler) continue

    if (!overBalls.some(breaksMaiden) && state.bowlerStats[bowlerIdForOver]) {
      state.bowlerStats[bowlerIdForOver].maidens++
    }
  }

  // ── Finalize bowler overs + economy ──────────────────────────
  for (const bs of Object.values(state.bowlerStats)) {
    bs.overs = oversDisplay(bs.legalBalls)
    bs.economy = bs.legalBalls > 0
      ? parseFloat(((bs.runs / bs.legalBalls) * 6).toFixed(2))
      : 0
  }

  // ── Finalize batter strike rates ──────────────────────────────
  for (const batt of Object.values(state.batterStats)) {
    batt.strikeRate = batt.balls > 0
      ? parseFloat(((batt.runs / batt.balls) * 100).toFixed(2))
      : 0
  }

  // ── Current on-field positions ────────────────────────────────
  const lastBall = balls[balls.length - 1]
  const { striker, nonStriker } = computeStrikeAfterBall(
    lastBall,
    state.legalBalls,
    lastBall.batter_id,
    lastBall.non_striker_id
  )
  state.currentStrikerId    = striker
  state.currentNonStrikerId = nonStriker
  state.currentBowlerId     = lastBall.bowler_id
  state.nextBallIsFreeHit   = nextBallIsFreeHit
  state.oversDisplay        = oversDisplay(state.legalBalls)

  // ── Clear dismissed player from on-field slots ────────────────
  // computeStrikeAfterBall has no dismissal awareness, so the dismissed
  // player's id can end up in currentStrikerId/currentNonStrikerId.
  // Null out whichever slot they occupy so the UI knows a new batter is needed.
  if (lastBall.dismissed_player_id) {
    if (state.currentStrikerId    === lastBall.dismissed_player_id) state.currentStrikerId    = null
    if (state.currentNonStrikerId === lastBall.dismissed_player_id) state.currentNonStrikerId = null
  }

  // Mark isStriker on batterStats (only for players still on the field)
  if (state.currentStrikerId    && state.batterStats[state.currentStrikerId])    state.batterStats[state.currentStrikerId].isStriker    = true
  if (state.currentNonStrikerId && state.batterStats[state.currentNonStrikerId]) state.batterStats[state.currentNonStrikerId].isStriker = false

  // ── Current partnership ───────────────────────────────────────
  if (state.wickets < 10 && state.currentStrikerId && state.currentNonStrikerId) {
    const partnershipBalls = lastWicketBallIndex >= 0
      ? balls.slice(lastWicketBallIndex + 1)
      : balls
    const partnershipRuns  = partnershipBalls.reduce((s, b) => {
      if (b.extras_type === 'penalty' && b.penalty_to_fielding) return s
      return s + totalBallRuns(b)
    }, 0)
    const partnershipBallCount = partnershipBalls.filter(b => isLegalDelivery(b)).length

    state.currentPartnership = {
      batter1Id: state.currentStrikerId!,
      batter2Id: state.currentNonStrikerId!,
      runs:  partnershipRuns,
      balls: partnershipBallCount,
    }
  }

  return state
}
