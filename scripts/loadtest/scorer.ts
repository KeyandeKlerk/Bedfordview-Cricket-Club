import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { isDbError } from '@/lib/db/errors'
import {
  acquireLock, completeMatch, endInnings, getScoringSetup, recordBall, releaseLock, renewLock, startInnings, startMatch,
  undoLastBall, type BallInput, type ScorerMatchPlayer,
} from '@/lib/db/scoring'
import type { Db } from '@/lib/db/types'
import { InningsSim, type BallDraft } from './balls'
import { newSlotMatch, type Fixtures } from './fixtures'
import type { Target } from './target'

export type BallSaved = { ballId: string; inningsId: string; matchId: string; savedAt: number; saveMs: number }

/** Errors that mean the script is wrong, not that the site is slow: they stop the run. */
const LOGIC = ['INVALID_BALL', 'SEQUENCE_CONFLICT', 'NOT_LOCK_HOLDER'] as const

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/**
 * Scores one match slot through the real RPCs, one ball every `ballSeconds`, and starts a new match in the slot
 * when one finishes. Events: 'ball' (BallSaved), 'undo' ({ ballId, matchId }), 'match' (new match id),
 * 'failedSave' (error code), 'fatal' (Error: stop the run).
 */
export class SlotScorer extends EventEmitter {
  matchId = ''
  private readonly sessionId = randomUUID()
  private stopped = false
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private loop: Promise<void> | null = null
  private seed: number

  constructor(
    private readonly db: Db, readonly slot: number, private readonly target: Target, private readonly fixtures: Fixtures,
    private readonly opts: { ballSeconds: number; undoRate: number; seed: number; overs: number },
  ) {
    super()
    this.seed = opts.seed
  }

  /** Starts the first match and returns once its first innings is open; balls then run in the background. */
  async start(): Promise<void> {
    await this.openMatch()
    this.loop = this.run().catch(e => { if (!this.stopped) this.emit('fatal', e instanceof Error ? e : new Error(String(e))) })
  }

  async stop(): Promise<void> {
    this.stopped = true
    if (this.heartbeat) clearInterval(this.heartbeat)
    await this.loop?.catch(() => undefined)
    if (this.matchId) await releaseLock(this.db, this.matchId, this.sessionId).catch(() => undefined)
  }

  private players: ScorerMatchPlayer[] = []
  private inningsId = ''
  private inningsNo = 1
  private sim!: InningsSim
  private seq = 1
  private lastBallId: string | null = null

  private side(side: 'home' | 'away') {
    return this.players.filter(p => p.side === side && !p.is_substitute)
      .sort((a, b) => (a.batting_order ?? 99) - (b.batting_order ?? 99)).map(p => p.id)
  }

  private async openMatch(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.matchId = await newSlotMatch(this.target, this.fixtures, this.opts.overs)
    await acquireLock(this.db, this.matchId, this.sessionId)
    this.heartbeat = setInterval(() => {
      renewLock(this.db, this.matchId, this.sessionId).catch(e => this.emit('heartbeatError', e))
    }, 30_000)
    const xi = (players: object[]) => ({ short_side: false, players })
    await startMatch(
      this.db, this.matchId,
      xi(this.fixtures.clubPlayerIds.map((id, i) => ({ player_id: id, is_captain: i === 0, is_keeper: i === 1, batting_order: i + 1 }))),
      xi(this.fixtures.awayNames.map((n, i) => ({ ...n, is_captain: i === 0, is_keeper: i === 1, batting_order: i + 1 }))),
      'home', 'bat',
    )
    this.players = (await getScoringSetup(this.db, this.matchId)).players
    this.emit('match', this.matchId)
    await this.openInnings(1)
  }

  private async openInnings(n: number, target?: number): Promise<void> {
    const batting = n === 1 ? 'home' : 'away'
    this.sim = new InningsSim({
      seed: this.seed++, battingIds: this.side(batting), bowlingIds: this.side(batting === 'home' ? 'away' : 'home'),
      overs: this.opts.overs, target,
    })
    const s = this.sim.state
    this.inningsId = await startInnings(this.db, this.matchId, n, s.strikerId, s.nonStrikerId, this.sim.openingBowler)
    this.inningsNo = n
    this.seq = 1
    this.lastBallId = null
  }

  /** end_innings, tolerating an innings the server already closed by itself. */
  private async closeInnings(): Promise<void> {
    try { await endInnings(this.db, this.inningsId, 'Load test', this.sessionId) }
    catch (e) { if (!isDbError(e, 'INNINGS_NOT_IN_PROGRESS')) throw e }
  }

  private async save(ball: BallInput): Promise<number | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const t0 = performance.now()
      try {
        await recordBall(this.db, ball, this.seq, this.sessionId)
        return performance.now() - t0
      } catch (e) {
        if (LOGIC.some(code => isDbError(e, code))) throw e
        if (attempt === 0) { await sleep(1000); continue }
        this.emit('failedSave', isDbError(e) ? e.code : 'NETWORK')
      }
    }
    return null
  }

  private pending: { draft: BallDraft; id: string } | null = null

  private async run(): Promise<void> {
    while (!this.stopped) {
      await sleep(this.opts.ballSeconds * 1000)
      if (this.stopped) return
      if (this.sim.over) { await this.nextPhase(); continue }
      // A ball that failed after its retry is sent again with the same id (record_ball is idempotent on it).
      const item = this.pending ?? { draft: this.sim.next()!, id: randomUUID() }
      const ms = await this.save({ ...item.draft, id: item.id, innings_id: this.inningsId } as BallInput)
      if (ms === null) { this.pending = item; continue }
      this.pending = null
      this.sim.apply(item.draft)
      this.seq++
      this.lastBallId = item.id
      this.emit('ball', { ballId: item.id, inningsId: this.inningsId, matchId: this.matchId, savedAt: Date.now(), saveMs: ms } satisfies BallSaved)
      if (this.lastBallId && Math.random() < this.opts.undoRate && !this.sim.over) {
        await undoLastBall(this.db, this.inningsId, this.sessionId)
        this.sim.undo()
        this.seq--
        this.emit('undo', { ballId: this.lastBallId, matchId: this.matchId })
        this.lastBallId = null
      }
    }
  }

  private async nextPhase(): Promise<void> {
    await this.closeInnings()
    if (this.inningsNo === 1) { await this.openInnings(2, this.sim.state.runs + 1); return }
    await completeMatch(this.db, this.matchId, this.sessionId)
    await releaseLock(this.db, this.matchId, this.sessionId).catch(() => undefined)
    await this.openMatch()
  }
}
