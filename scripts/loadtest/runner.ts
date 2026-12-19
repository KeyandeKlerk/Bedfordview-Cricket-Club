import { abandonMatch } from '@/lib/db/scoring'
import type { Db } from '@/lib/db/types'
import { isAborted, throwIfAborted } from './abort'
import type { LoadtestArgs } from './args'
import { signIn } from './clients'
import { Collector } from './collector'
import type { Fixtures } from './fixtures'
import { baselineRtt, measureLoop } from './health'
import { SlotScorer, type BallSaved } from './scorer'
import { judgeStep, type StepMetrics, type Verdict } from './stats'
import type { Target } from './target'
import { Viewer } from './viewer'

export type Probe = { matches: number; viewersPerMatch: number; metrics: StepMetrics; verdict: Verdict }

const RAMP_MS = 30_000
const PAUSE_MS = 15_000
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Runs one match count: its scorers stay up across that count's probes; viewers are fresh for every probe. */
export class MatchCountRun {
  private readonly collector = new Collector()
  private scorers: SlotScorer[] = []
  private dbs: Db[] = []
  private fatal: Error | null = null
  private viewers: { slot: number; v: Viewer }[] = []
  readonly probes: Probe[] = []

  constructor(private readonly args: LoadtestArgs, private readonly target: Target, private readonly fixtures: Fixtures, private readonly matches: number) {}

  async start(): Promise<void> {
    for (let slot = 0; slot < this.matches; slot++) {
      throwIfAborted()
      const acct = this.fixtures.scorers[slot]
      const db = await signIn(this.target, acct.email, acct.password) // one at a time: auth rate limits
      this.dbs.push(db)
      const s = new SlotScorer(db, slot, this.target, this.fixtures, {
        ballSeconds: this.args.ballSeconds, undoRate: this.args.undoRate, seed: 1000 * this.matches + slot, overs: this.args.overs,
      })
      s.on('ball', (b: BallSaved) => this.collector.ballSaved(b))
      s.on('undo', (u: { ballId: string }) => this.collector.undone(u.ballId))
      s.on('failedSave', () => this.collector.failedSave())
      s.on('fatal', (e: Error) => { this.fatal ??= e })
      s.on('match', (id: string) => { for (const x of this.viewers) if (x.slot === slot) void x.v.watch(id) })
      this.scorers.push(s)
      await s.start()
    }
  }

  /** One probe: viewers join over 30 s, the step runs, numbers are judged, viewers leave, a 15 s pause. */
  async step(viewersPerMatch: number, onProgress?: (msg: string) => void): Promise<Verdict> {
    throwIfAborted()
    if (this.fatal) throw this.fatal
    const baseline = await baselineRtt(this.target)
    this.collector.reset()
    const loop = measureLoop()
    const total = viewersPerMatch * this.matches
    this.viewers = []
    for (let i = 0; i < total; i++) {
      const slot = i % this.matches
      this.viewers.push({ slot, v: new Viewer(`m${this.matches}-v${i}`, this.target, this.collector, this.args.pageLoads) })
    }
    onProgress?.(`${this.matches} match${this.matches === 1 ? '' : 'es'} × ${viewersPerMatch} viewers: joining`)
    await Promise.all(this.viewers.map(({ slot, v }, i) => sleep((i / total) * RAMP_MS).then(() => (isAborted() ? undefined : v.watch(this.scorers[slot].matchId)))))
    const end = Date.now() + this.args.stepMinutes * 60_000 - RAMP_MS
    while (Date.now() < end && !this.fatal && !isAborted()) await sleep(1000)
    const loopP95Ms = loop.stop()
    const metrics = this.collector.snapshot({ matches: this.matches, viewersPerMatch, loopP95Ms, baselineRttMs: baseline })
    await Promise.all(this.viewers.map(({ v }) => v.leave().catch(() => undefined)))
    this.viewers = []
    if (this.fatal) throw this.fatal
    throwIfAborted()
    const verdict = judgeStep(metrics, this.args.thresholds)
    this.probes.push({ matches: this.matches, viewersPerMatch, metrics, verdict })
    onProgress?.(`${this.matches} × ${viewersPerMatch}: ${verdict.good ? 'good' : verdict.reasons.join('; ')}`)
    await sleep(PAUSE_MS)
    return verdict
  }

  /** Stops the scorers and abandons their live matches (cleanup deletes them later). */
  async stop(): Promise<void> {
    await Promise.all(this.viewers.map(({ v }) => v.leave().catch(() => undefined)))
    for (const [i, s] of this.scorers.entries()) {
      await s.stop()
      if (s.matchId) await abandonMatch(this.dbs[i], s.matchId, 'Load test').catch(() => undefined)
    }
  }
}
