import type { BallSaved } from './scorer'
import type { StepMetrics } from './stats'

/** A live event later than this after the save counts as missed. */
const MISS_AFTER_MS = 10_000

type Pair = { savedAt: number; eventAt: number | null; seen: boolean }

/**
 * Gathers one step's numbers. A (viewer, ball) pair is expected when the viewer was watching that ball's match
 * when it was saved; only expected pairs produce screen and delivery times, so a viewer that just joined or just
 * moved to its slot's next match is not blamed for balls from before.
 */
export class Collector {
  private watching = new Map<string, { matchId: string; since: number }>()
  private pairs = new Map<string, Pair>() // `${viewer}|${ball}`
  private undoneBalls = new Set<string>()
  private screenMs: number[] = []
  private deliveryMs: number[] = []
  private saveMs: number[] = []
  private failedSaves = 0
  private readMs: number[] = []
  private readErrors = 0
  private refusals: string[] = []
  private pageLoadMs: number[] = []
  private pageLoadErrors = 0

  watch(viewerId: string, matchId: string, at: number = Date.now()): void {
    this.watching.set(viewerId, { matchId, since: at })
  }

  leave(viewerId: string): void { this.watching.delete(viewerId) }

  ballSaved(e: BallSaved): void {
    this.saveMs.push(e.saveMs)
    for (const [viewer, w] of this.watching) {
      if (w.matchId === e.matchId && w.since <= e.savedAt) {
        this.pairs.set(`${viewer}|${e.ballId}`, { savedAt: e.savedAt, eventAt: null, seen: false })
      }
    }
  }

  failedSave(): void { this.failedSaves++ }

  undone(ballId: string): void { this.undoneBalls.add(ballId) }

  eventArrived(viewerId: string, ballId: string | null, at: number = Date.now()): void {
    if (!ballId) return
    const p = this.pairs.get(`${viewerId}|${ballId}`)
    if (!p || p.eventAt !== null) return
    p.eventAt = at
    this.deliveryMs.push(at - p.savedAt)
  }

  ballSeen(viewerId: string, ballId: string, at: number = Date.now()): void {
    const p = this.pairs.get(`${viewerId}|${ballId}`)
    if (!p || p.seen) return
    p.seen = true
    this.screenMs.push(at - p.savedAt)
  }

  read(ms: number, ok: boolean): void {
    this.readMs.push(ms)
    if (!ok) this.readErrors++
  }

  refused(reason: string): void { this.refusals.push(reason) }

  pageLoad(ms: number, ok: boolean): void {
    this.pageLoadMs.push(ms)
    if (!ok) this.pageLoadErrors++
  }

  snapshot(meta: Pick<StepMetrics, 'matches' | 'viewersPerMatch' | 'loopP95Ms' | 'baselineRttMs'>, now: number = Date.now()): StepMetrics {
    let expected = 0
    let missed = 0
    const neverShown: number[] = []
    for (const [key, p] of this.pairs) {
      if (this.undoneBalls.has(key.slice(key.indexOf('|') + 1))) continue
      if (now - p.savedAt < MISS_AFTER_MS) continue
      expected++
      if (p.eventAt === null || p.eventAt - p.savedAt > MISS_AFTER_MS) missed++
      // A ball the viewer's screen never showed (reads hung or failed) is an infinitely slow screen time, so a
      // saturated site cannot pass on its few fast early reads.
      if (!p.seen) neverShown.push(Number.POSITIVE_INFINITY)
    }
    return {
      ...meta,
      screenMs: [...this.screenMs, ...neverShown], deliveryMs: [...this.deliveryMs], missedEvents: missed, expectedEvents: expected,
      saveMs: [...this.saveMs], failedSaves: this.failedSaves, readMs: [...this.readMs], readErrors: this.readErrors,
      reads: this.readMs.length, refusedConnections: this.refusals.length, refusalReasons: [...this.refusals],
      pageLoadMs: [...this.pageLoadMs], pageLoadErrors: this.pageLoadErrors,
    }
  }

  /** Between steps: forget the numbers, keep who is watching what. */
  reset(): void {
    this.pairs.clear(); this.undoneBalls.clear()
    this.screenMs = []; this.deliveryMs = []; this.saveMs = []; this.failedSaves = 0
    this.readMs = []; this.readErrors = 0; this.refusals = []; this.pageLoadMs = []; this.pageLoadErrors = 0
  }
}
