import { getAllMatchBalls, getInningsStates, getMatch, getScorecard, subscribeMatch } from '@/lib/db/cricket'
import { pickActiveInnings } from '@/lib/cricket/publicInnings'
import type { Db } from '@/lib/db/types'
import { anonClient } from './clients'
import type { Collector } from './collector'
import type { Target } from './target'

/** As the live page (app/matches/[id]/_components/LiveMatchView.tsx): coalesce, poll only while unhealthy. */
const COALESCE_MS = 250
const POLL_MS = 15_000

/**
 * One anonymous visitor on a live match page: its own client and websocket, the page's channel, and the page's
 * four reads after every change.
 */
export class Viewer {
  private readonly db: Db
  private matchId = ''
  private unsubscribe: (() => void) | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private poll: ReturnType<typeof setInterval> | null = null
  private loadedPage = false
  private leaving = false

  constructor(readonly id: string, private readonly target: Target, private readonly collector: Collector, private readonly pageLoads: boolean) {
    this.db = anonClient(target)
  }

  private async timed<T>(p: Promise<T>): Promise<T | null> {
    const t0 = performance.now()
    try {
      const v = await p
      this.collector.read(performance.now() - t0, true)
      return v
    } catch {
      this.collector.read(performance.now() - t0, false)
      return null
    }
  }

  private async refetch(matchId: string): Promise<void> {
    const [m, sc] = await Promise.all([
      this.timed(getMatch(this.db, matchId)),
      this.timed(getScorecard(this.db, matchId)),
      this.timed(getInningsStates(this.db, matchId)),
    ])
    if (!m || !sc) return
    const active = pickActiveInnings(sc.innings, null, m.status)
    if (!active) return
    const balls = await this.timed(getAllMatchBalls(this.db, matchId, active.id))
    if (matchId !== this.matchId || !balls) return
    const now = Date.now()
    for (const b of balls) if (b.id) this.collector.ballSeen(this.id, b.id, now)
  }

  private schedule(matchId: string) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { void this.refetch(matchId) }, COALESCE_MS)
  }

  /** Opens a match page (or moves to the slot's next match, which counts nothing from the gap). */
  async watch(matchId: string): Promise<void> {
    this.stopChannel()
    this.matchId = matchId
    this.leaving = false
    // Live events are expected from the moment the channel is connected (SUBSCRIBED, below); balls before that
    // reach a real visitor through the first load, not the channel.
    this.collector.leave(this.id)
    if (this.pageLoads && !this.loadedPage) {
      this.loadedPage = true
      const t0 = performance.now()
      try {
        const res = await fetch(`${this.target.siteUrl}/matches/${matchId}`)
        await res.arrayBuffer()
        this.collector.pageLoad(performance.now() - t0, res.ok)
      } catch {
        this.collector.pageLoad(performance.now() - t0, false)
      }
    }
    void this.refetch(matchId)
    this.unsubscribe = subscribeMatch(this.db, matchId, (change) => {
      if (change.table === 'ball_events' && change.eventType === 'INSERT') {
        this.collector.eventArrived(this.id, (change.new as { id?: string } | null)?.id ?? null)
      }
      this.schedule(matchId)
    }, (status) => {
      if (status === 'SUBSCRIBED') {
        this.stopPoll()
        if (matchId === this.matchId) this.collector.watch(this.id, matchId)
        return
      }
      if (this.leaving) return
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.collector.refused(status)
        if (!this.poll) this.poll = setInterval(() => { void this.refetch(matchId) }, POLL_MS)
      }
    })
  }

  private stopPoll() { if (this.poll) { clearInterval(this.poll); this.poll = null } }

  private stopChannel() {
    this.leaving = true
    if (this.timer) clearTimeout(this.timer)
    this.stopPoll()
    this.unsubscribe?.()
    this.unsubscribe = null
  }

  async leave(): Promise<void> {
    this.stopChannel()
    this.collector.leave(this.id)
    await this.db.realtime.disconnect()
  }
}
