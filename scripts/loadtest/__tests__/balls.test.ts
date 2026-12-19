import { describe, expect, it } from 'vitest'
import { InningsSim, type BallDraft } from '../balls'
import { computeInningsState } from '@/lib/cricket/engine'
import { validateBall } from '@/lib/cricket/validators'
import type { BallEvent } from '@/lib/cricket/types'

const bat = Array.from({ length: 11 }, (_, i) => `b${i}`)
const bowl = Array.from({ length: 11 }, (_, i) => `f${i}`)

function asEvent(d: BallDraft, seq: number): BallEvent {
  return {
    id: `x${seq}`, innings_id: 'i', match_id: 'm', sequence_number: seq, over_number: 0, ball_in_over: 0,
    noball_runs_type: null, fielder2_id: null, fielder2_substitute_name: null, penalty_reason: null,
    penalty_to_fielding: false, commentary: null, created_at: '', fielder_substitute_name: null,
    ...d,
  } as BallEvent
}

function play(seed: number, overs: number, target?: number) {
  const sim = new InningsSim({ seed, battingIds: bat, bowlingIds: bowl, overs, target })
  const applied: BallEvent[] = []
  const overBowlers: string[] = []
  for (let d = sim.next(); d; d = sim.next()) {
    const state = computeInningsState(applied, new Map())
    const v = validateBall(d as Partial<BallEvent>, state, { overs_per_innings: overs, free_hit_on_no_ball: true })
    if (!v.valid) throw new Error(`seed ${seed} ball ${applied.length + 1}: ${v.error}`)
    expect(d.batter_id).toBe(sim.state.strikerId)
    expect(d.non_striker_id).toBe(sim.state.nonStrikerId)
    const legalBefore = state.legalBalls
    if (legalBefore % 6 === 0 && overBowlers.length === legalBefore / 6) overBowlers.push(d.bowler_id)
    sim.apply(d)
    applied.push(asEvent(d, applied.length + 1))
  }
  return { sim, state: computeInningsState(applied, new Map()), overBowlers }
}

describe('InningsSim', () => {
  it('drafts only legal balls over many innings, with the right batters', () => {
    for (let seed = 1; seed <= 50; seed++) play(seed, 20)
  })
  it('ends at the overs, all out, or the target', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { state } = play(seed, 20)
      expect(state.legalBalls === 120 || state.wickets === 10).toBe(true)
      const chase = play(seed, 20, 60).state
      expect(chase.legalBalls === 120 || chase.wickets === 10 || chase.totalRuns >= 60).toBe(true)
      if (chase.totalRuns >= 60) expect(chase.totalRuns - 60).toBeLessThan(7)
    }
  })
  it('never lets a bowler bowl two overs in a row or more than a fifth of the overs', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { overBowlers } = play(seed, 20)
      overBowlers.forEach((b, i) => { if (i > 0) expect(b).not.toBe(overBowlers[i - 1]) })
      const counts = overBowlers.reduce<Record<string, number>>((m, b) => ({ ...m, [b]: (m[b] ?? 0) + 1 }), {})
      Object.values(counts).forEach(n => expect(n).toBeLessThanOrEqual(4))
    }
  })
  it('repeats itself for the same seed', () => {
    const a = new InningsSim({ seed: 7, battingIds: bat, bowlingIds: bowl, overs: 20 })
    const b = new InningsSim({ seed: 7, battingIds: bat, bowlingIds: bowl, overs: 20 })
    for (let i = 0; i < 30; i++) { const x = a.next()!, y = b.next()!; expect(x).toEqual(y); a.apply(x); b.apply(y) }
  })
  it('drafts a valid ball again after an undo', () => {
    const sim = new InningsSim({ seed: 3, battingIds: bat, bowlingIds: bowl, overs: 20 })
    const applied: BallEvent[] = []
    for (let i = 0; i < 40; i++) {
      const d = sim.next()!
      sim.apply(d); applied.push(asEvent(d, applied.length + 1))
      if (i % 7 === 6) { sim.undo(); applied.pop() }
      const next = sim.next()!
      const v = validateBall(next as Partial<BallEvent>, computeInningsState(applied, new Map()), { overs_per_innings: 20, free_hit_on_no_ball: true })
      expect(v).toEqual({ valid: true })
      expect(next.batter_id).toBe(sim.state.strikerId)
    }
  })
})
