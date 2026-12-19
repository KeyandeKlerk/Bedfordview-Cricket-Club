import { computeStrikeAfterBall } from '@/lib/cricket/engine'
import type { BallEvent } from '@/lib/cricket/types'
import type { BallInput } from '@/lib/db/scoring'

/** A ball ready for record_ball, without its id and innings (the scorer adds those). */
export type BallDraft = Omit<BallInput, 'id' | 'innings_id'> & {
  batter_id: string; non_striker_id: string; bowler_id: string
  runs_off_bat: number; extras_type: BallEvent['extras_type']; extras_runs: number
  is_boundary_four: boolean; is_boundary_six: boolean
  dismissal_type: BallEvent['dismissal_type']; dismissed_player_id: string | null; fielder_id: string | null
}

type State = {
  runs: number; wickets: number; legalBalls: number
  strikerId: string; nonStrikerId: string; bowlerId: string
  nextBatter: number; overBowlers: string[]; freeHit: boolean
}

/** mulberry32: small, fast, seeded. */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * One innings of believable T20 cricket, every ball legal under lib/cricket's rules: the mix is roughly dot 35 %,
 * one 30 %, two 8 %, three 1 %, four 11 %, six 4 %, wide 4 %, no-ball 1 %, wicket 6 % (bowled or caught; never on
 * a free hit). A new bowler each over, never the last over's, at most a fifth of the overs each.
 */
export class InningsSim {
  private s: State
  private history: State[] = []
  private readonly rand: () => number
  private readonly bowlers: string[]
  private readonly maxOvers: number

  constructor(private readonly opts: { seed: number; battingIds: string[]; bowlingIds: string[]; overs: number; target?: number }) {
    this.rand = rng(opts.seed)
    // Six bowlers from the end of the order (the top of a fielding XI bats; its keeper is second).
    this.bowlers = opts.bowlingIds.slice(-Math.min(6, opts.bowlingIds.length))
    this.maxOvers = Math.ceil(opts.overs / 5)
    if (this.bowlers.length * this.maxOvers < opts.overs || this.bowlers.length < 2) {
      throw new Error('Not enough bowlers for the overs.')
    }
    this.s = {
      runs: 0, wickets: 0, legalBalls: 0, strikerId: opts.battingIds[0], nonStrikerId: opts.battingIds[1],
      bowlerId: '', nextBatter: 2, overBowlers: [], freeHit: false,
    }
    this.pickBowler()
  }

  get state(): Readonly<State> { return this.s }

  get over(): boolean {
    const { runs, wickets, legalBalls } = this.s
    return legalBalls >= this.opts.overs * 6 || wickets >= this.opts.battingIds.length - 1 ||
      (this.opts.target !== undefined && runs >= this.opts.target)
  }

  /** The opening bowler (for start_innings). */
  get openingBowler(): string { return this.s.overBowlers[0] }

  private pickBowler() {
    const over = Math.floor(this.s.legalBalls / 6)
    if (this.s.overBowlers.length > over) { this.s.bowlerId = this.s.overBowlers[over]; return }
    const last = this.s.overBowlers[over - 1]
    const count = (b: string) => this.s.overBowlers.filter(x => x === b).length
    const options = this.bowlers.filter(b => b !== last && count(b) < this.maxOvers)
    // Prefer the bowlers with the most overs left so nobody runs out of options late in the innings.
    const most = Math.max(...options.map(b => this.maxOvers - count(b)))
    const best = options.filter(b => this.maxOvers - count(b) === most)
    const pick = best[Math.floor(this.rand() * best.length)]
    this.s.overBowlers = [...this.s.overBowlers, pick]
    this.s.bowlerId = pick
  }

  /** The next ball, or null when the innings is over. */
  next(): BallDraft | null {
    if (this.over) return null
    this.pickBowler()
    const base: BallDraft = {
      batter_id: this.s.strikerId, non_striker_id: this.s.nonStrikerId, bowler_id: this.s.bowlerId,
      runs_off_bat: 0, extras_type: null, extras_runs: 0, is_boundary_four: false, is_boundary_six: false,
      dismissal_type: null, dismissed_player_id: null, fielder_id: null,
    }
    const r = this.rand() * 100
    if (r < 35) return base
    if (r < 65) return { ...base, runs_off_bat: 1 }
    if (r < 73) return { ...base, runs_off_bat: 2 }
    if (r < 74) return { ...base, runs_off_bat: 3 }
    if (r < 85) return { ...base, runs_off_bat: 4, is_boundary_four: true }
    if (r < 89) return { ...base, runs_off_bat: 6, is_boundary_six: true }
    if (r < 93) return { ...base, extras_type: 'wide', extras_runs: 1 }
    if (r < 94) return { ...base, extras_type: 'no_ball', extras_runs: 1 }
    if (this.s.freeHit) return base
    if (this.rand() < 0.6) return { ...base, dismissal_type: 'bowled', dismissed_player_id: this.s.strikerId }
    const fielders = this.opts.bowlingIds.filter(f => f !== this.s.bowlerId)
    return {
      ...base, dismissal_type: 'caught', dismissed_player_id: this.s.strikerId,
      fielder_id: fielders[Math.floor(this.rand() * fielders.length)],
    }
  }

  /** Records a ball the server accepted. */
  apply(d: BallDraft): void {
    this.history.push({ ...this.s, overBowlers: [...this.s.overBowlers] })
    const s = this.s
    const legal = d.extras_type !== 'wide' && d.extras_type !== 'no_ball'
    s.runs += d.runs_off_bat + d.extras_runs
    if (legal) s.legalBalls += 1
    s.freeHit = d.extras_type === 'no_ball'
    if (d.dismissal_type) {
      s.wickets += 1
      // The new batter takes the dismissed striker's place; the end-of-over swap still applies.
      const incoming = this.opts.battingIds[s.nextBatter] ?? s.strikerId
      s.nextBatter += 1
      s.strikerId = incoming
      if (legal && s.legalBalls % 6 === 0) [s.strikerId, s.nonStrikerId] = [s.nonStrikerId, s.strikerId]
    } else {
      const next = computeStrikeAfterBall(d as unknown as BallEvent, s.legalBalls, s.strikerId, s.nonStrikerId)
      s.strikerId = next.striker
      s.nonStrikerId = next.nonStriker
    }
  }

  /** Forgets the last applied ball (after undo_last_ball). */
  undo(): void {
    const prev = this.history.pop()
    if (prev) this.s = prev
  }
}
