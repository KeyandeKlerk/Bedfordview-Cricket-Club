import type { Thresholds } from './args'

/** Nearest-rank percentile; null when there are no values. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length))
  return sorted[rank - 1]
}

export type StepMetrics = {
  matches: number
  viewersPerMatch: number
  /** Scorer's save returned → a viewer's refetch contained the ball, one per (viewer, ball). */
  screenMs: number[]
  /** Scorer's save returned → the live event reached the viewer. */
  deliveryMs: number[]
  missedEvents: number
  expectedEvents: number
  saveMs: number[]
  failedSaves: number
  readMs: number[]
  readErrors: number
  reads: number
  refusedConnections: number
  refusalReasons: string[]
  pageLoadMs: number[]
  pageLoadErrors: number
  loopP95Ms: number
  baselineRttMs: number
}

export type Verdict = { good: boolean; machineLimited: boolean; reasons: string[] }

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`
const pct = (n: number, of: number) => (of === 0 ? 0 : (n / of) * 100)

/** The pass rule of the design: every threshold must hold over the step. */
export function judgeStep(m: StepMetrics, t: Thresholds): Verdict {
  const reasons: string[] = []
  const screen = percentile(m.screenMs, 95)
  if (screen === null) reasons.push('no ball reached a viewer')
  else if (screen === Number.POSITIVE_INFINITY) {
    const never = m.screenMs.filter(x => x === Number.POSITIVE_INFINITY).length
    reasons.push(`${pct(never, m.screenMs.length).toFixed(1)} % of balls never reached a viewer's screen`)
  } else if (screen > t.screenP95Ms) reasons.push(`ball to screen p95 ${secs(screen)} > ${t.screenP95Ms / 1000} s`)
  const save = percentile(m.saveMs, 95)
  const saveLimit = t.saveP95Ms + m.baselineRttMs
  if (save !== null && save > saveLimit) reasons.push(`scorer save p95 ${secs(save)} > ${secs(saveLimit)} (1 s + round trip)`)
  if (m.failedSaves > 0) reasons.push(`${m.failedSaves} ball save${m.failedSaves === 1 ? '' : 's'} failed after a retry`)
  if (pct(m.missedEvents, m.expectedEvents) > t.missedPct) {
    reasons.push(`${pct(m.missedEvents, m.expectedEvents).toFixed(1)} % of live events missed`)
  }
  if (pct(m.readErrors, m.reads) > t.readErrorPct) reasons.push(`${pct(m.readErrors, m.reads).toFixed(1)} % of reads failed`)
  if (m.refusedConnections > 0) {
    const why = [...new Set(m.refusalReasons)].slice(0, 3).join('; ')
    reasons.push(`${m.refusedConnections} live connection${m.refusedConnections === 1 ? '' : 's'} refused${why ? ` (${why})` : ''}`)
  }
  const machineLimited = m.loopP95Ms > t.loopP95Ms
  if (machineLimited) reasons.push(`test machine busy (event-loop delay p95 ${Math.round(m.loopP95Ms)} ms)`)
  return { good: reasons.length === 0, machineLimited, reasons }
}
