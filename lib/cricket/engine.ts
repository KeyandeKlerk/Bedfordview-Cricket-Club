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

export function isWideOrNoBall(ball: BallEvent): boolean {
  return ball.extras_type === 'wide' || ball.extras_type === 'no_ball'
}

export function isLegalDelivery(ball: BallEvent): boolean {
  return !isWideOrNoBall(ball)
}

/** Total runs added to the innings score on this ball */
export function totalBallRuns(ball: BallEvent): number {
  return ball.runs_off_bat + ball.extras_runs
}

/**
 * Runs charged to the bowler.
 * Byes and leg-byes are NOT charged to the bowler.
 * Penalty runs are NOT charged to the bowler.
 * Wides and no-ball extras ARE charged to the bowler.
 */
export function bowlerRuns(ball: BallEvent): number {
  if (ball.extras_type === 'bye' || ball.extras_type === 'leg_bye' || ball.extras_type === 'penalty') {
    return ball.runs_off_bat  // typically 0 for bye/leg-bye
  }
  return ball.runs_off_bat + ball.extras_runs
}

/**
 * Returns true when the innings has reached a natural conclusion:
 *   - 10 wickets have fallen, OR
 *   - all allocated overs have been bowled (legalBalls >= oversPerInnings * 6)
 *
 * A false result does NOT prevent the scorer from manually ending the innings
 * (declare / weather / forfeit). It only signals that a confirmation prompt
 * should be shown before ending early.
 */
export function isNaturalEnd(state: InningsState, oversPerInnings: number, target?: number | null): boolean {
  if (target != null && state.totalRuns >= target) return true
  return state.wickets >= 10 || state.legalBalls >= oversPerInnings * 6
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
  const isEndOfOver = legalBallsAfterThisBall > 0 && legalBallsAfterThisBall % 6 === 0

  // Physical runs determine crossing — penalty runs (wide +1, no-ball +1) don't count
  let physicalRuns: number
  if (ball.extras_type === 'wide') {
    physicalRuns = Math.max(0, ball.extras_runs - 1)
  } else if (ball.extras_type === 'no_ball') {
    physicalRuns = ball.runs_off_bat
  } else {
    physicalRuns = ball.runs_off_bat + ball.extras_runs
  }
  const crossForRuns = physicalRuns % 2 === 1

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

/**
 * After correcting a ball's runs/extras, recomputes who should be batter /
 * non-striker on every subsequent ball and returns the rows that need updating.
 *
 * Pass `balls` with the corrected ball already carrying its new values.
 * Returns an empty array when nothing downstream needs to change.
 */
export function recomputeBatterSequence(
  balls: BallEvent[],
  correctedIndex: number,
): Array<{ id: string; batter_id: string; non_striker_id: string }> {
  if (correctedIndex >= balls.length - 1) return []

  // Legal-ball count up to and including the corrected ball
  let legalCount = 0
  for (let i = 0; i <= correctedIndex; i++) {
    if (isLegalDelivery(balls[i])) legalCount++
  }

  // Strike state immediately after the corrected ball
  const cb = balls[correctedIndex]
  let { striker, nonStriker } = computeStrikeAfterBall(
    cb, legalCount, cb.batter_id, cb.non_striker_id,
  )

  const updates: Array<{ id: string; batter_id: string; non_striker_id: string }> = []

  for (let i = correctedIndex + 1; i < balls.length; i++) {
    const ball = balls[i]

    // Both batter slots are already correct — everything after is fine too
    if (ball.batter_id === striker && ball.non_striker_id === nonStriker) break

    updates.push({ id: ball.id, batter_id: striker, non_striker_id: nonStriker })

    // Advance using the corrected positions (not the stale stored ones)
    if (isLegalDelivery(ball)) legalCount++
    ;({ striker, nonStriker } = computeStrikeAfterBall(ball, legalCount, striker, nonStriker))
  }

  return updates
}

// ── FULL INNINGS STATE ────────────────────────────────────────────────────────

const BOWLER_WICKET_TYPES: DismissalType[] = [
  'bowled', 'caught', 'lbw', 'stumped', 'hit_wicket',
]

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
 */
export function computeInningsState(
  balls: BallEvent[],
  playerNames: Map<string, string>
): InningsState {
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

  if (balls.length === 0) return empty

  const state: InningsState = {
    ...empty,
    inningsId: balls[0].innings_id,
    extras: { wide: 0, no_ball: 0, bye: 0, leg_bye: 0, penalty: 0, total: 0 },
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
    // Wides: batter doesn't face the ball
    if (ball.extras_type !== 'wide') {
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
    if (!ballsByOver.has(ball.over_number)) ballsByOver.set(ball.over_number, [])
    ballsByOver.get(ball.over_number)!.push(ball)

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
      if (ball.dismissal_type === 'retired_hurt') {
        state.batterStats[dismissedId].isOut = false
      } else {
        state.wickets++
        if (BOWLER_WICKET_TYPES.includes(ball.dismissal_type as DismissalType)) {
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

  // ── Maidens (spec: bye breaks a maiden) ──────────────────────
  for (const [, overBalls] of ballsByOver) {
    if (overBalls.length === 0) continue
    const legalInOver = overBalls.filter(b => isLegalDelivery(b)).length
    if (legalInOver < 6) continue  // incomplete over cannot be a maiden

    const bowlerIdForOver = overBalls[0].bowler_id
    // In the (unusual) case the over was bowled by multiple bowlers, skip
    const allSameBowler = overBalls.every(b => b.bowler_id === bowlerIdForOver)
    if (!allSameBowler) continue

    const totalRunsInOver = overBalls.reduce((s, b) => s + totalBallRuns(b), 0)
    if (totalRunsInOver === 0 && state.bowlerStats[bowlerIdForOver]) {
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
