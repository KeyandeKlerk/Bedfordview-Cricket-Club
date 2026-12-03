import type { Table } from 'dexie'
import { toDbError, isDbError, type DbError } from '@/lib/db/errors'
import { conflictCurrentMax, isUndoneBall, recordBall, type BallInput, type BallRow } from '@/lib/db/scoring'
import type { Db } from '@/lib/db/types'

/**
 * Offline ball queue (minimal adapter, P2b redesigns it as an outbox). Each queued ball is a record_ball call
 * waiting to be replayed: record_ball is idempotent on ball.id, so replaying an already-stored ball is safe.
 * Annotations travel in the ball payload; annotating a ball after it synced is correctBall (online only).
 */

const QUEUE_WARN_THRESHOLD = 250
const QUEUE_HARD_CAP = 300

export type QueuedBall = {
  id: string // = ball.id
  matchId: string
  inningsId: string
  ball: BallInput
  expectedSequence: number
  enqueuedAt: number
}

export type EnqueueInput = Pick<QueuedBall, 'matchId' | 'inningsId' | 'ball' | 'expectedSequence'>

export type FlushHooks = {
  /**
   * Identifies the caller. A call that joins a running flush replaces an earlier joiner with the same key (the
   * latest closures win) and a hooks object already joined is not added twice, so repeated calls from one
   * caller (timer + "Sync now") never produce duplicate outcomes.
   */
  key?: string
  onRecorded?: (row: BallRow) => void
  /** SEQUENCE_CONFLICT: refetch balls; the item stays queued. currentMax is null if the detail was unparseable. */
  onConflict: (currentMax: number | null) => void
  /** NOT_LOCK_HOLDER: go read-only; the item stays queued. */
  onLockLost: () => void
  /** Any other failure (network, validation): the item stays queued and the flush pauses. */
  onError?: (e: DbError) => void
}

export type FlushResult = 'done' | 'paused'

// In-memory fallback (used when IndexedDB is unavailable: private browsing, some WebViews)
let memoryQueue: QueuedBall[] = []

type QueueDb = { pendingBalls: Table<QueuedBall, string> }
let dexie: QueueDb | null = null

async function getDb(): Promise<QueueDb | null> {
  if (dexie) return dexie
  try {
    const { default: Dexie } = await import('dexie')
    const database = new Dexie('BCCScorerQueue')
    database.version(1).stores({ balls: 'id, innings_id, sequence_number' })
    database.version(2).stores({ balls: 'id, innings_id, sequence_number', pendingAnnotations: 'ballId' })
    // v3: record_ball replay queue. The v1/v2 tables held direct table-write payloads for the retired schema,
    // which cannot be replayed through record_ball, so they are dropped.
    database.version(3).stores({ balls: null, pendingAnnotations: null, pendingBalls: 'id, matchId, enqueuedAt' })
    dexie = database as unknown as QueueDb
    return dexie
  } catch {
    return null
  }
}

const byAge = (a: QueuedBall, b: QueuedBall) => a.enqueuedAt - b.enqueuedAt || a.expectedSequence - b.expectedSequence

async function all(matchId?: string): Promise<QueuedBall[]> {
  const d = await getDb()
  let rows: QueuedBall[] = []
  if (d) {
    try {
      rows = await (matchId ? d.pendingBalls.where('matchId').equals(matchId).toArray() : d.pendingBalls.toArray())
    } catch { /* IndexedDB failed mid-session: memory fallback only */ }
  }
  // A ball whose IndexedDB write failed lives in memory; include it (IndexedDB copy wins on a shared id).
  const ids = new Set(rows.map((r) => r.id))
  rows.push(...memoryQueue.filter((b) => !ids.has(b.id) && (!matchId || b.matchId === matchId)))
  return rows.sort(byAge)
}

async function remove(id: string): Promise<void> {
  memoryQueue = memoryQueue.filter((b) => b.id !== id)
  const d = await getDb()
  if (d) {
    try { await d.pendingBalls.delete(id) } catch { /* memory fallback already updated */ }
  }
}

/** One match's queued balls, oldest first: for optimistic display and the next expected sequence. */
export async function listQueued(matchId: string): Promise<QueuedBall[]> {
  return all(matchId)
}

export async function pendingCount(matchId: string): Promise<number> {
  return (await all(matchId)).length
}

async function store(row: QueuedBall): Promise<void> {
  const d = await getDb()
  if (d) {
    try {
      await d.pendingBalls.put(row)
      memoryQueue = memoryQueue.filter((b) => b.id !== row.id) // IndexedDB copy is now authoritative
      return
    } catch { /* fall back to memory */ }
  }
  memoryQueue = [...memoryQueue.filter((b) => b.id !== row.id), row]
}

/**
 * Queue a ball for replay. Re-enqueuing an id already queued replaces it in place: it keeps its original
 * enqueuedAt (so replay order is unchanged) and is allowed even at the cap (the queue does not grow).
 * { warned } from QUEUE_WARN_THRESHOLD queued balls; { blocked } (nothing stored) at QUEUE_HARD_CAP.
 */
export async function enqueueBall(input: EnqueueInput): Promise<{ warned: boolean; blocked: boolean }> {
  const queued = await all() // the cap is per device, across matches
  const existing = queued.find((b) => b.id === input.ball.id)
  const count = existing ? queued.length - 1 : queued.length
  if (count >= QUEUE_HARD_CAP) return { warned: false, blocked: true }
  await store({
    id: input.ball.id, matchId: input.matchId, inningsId: input.inningsId,
    ball: input.ball, expectedSequence: input.expectedSequence, enqueuedAt: existing?.enqueuedAt ?? Date.now(),
  })
  return { warned: count + 1 >= QUEUE_WARN_THRESHOLD, blocked: false }
}

/**
 * After onConflict and a refetch of the server's balls: renumbers expectedSequence of the match's queued balls
 * contiguously from nextSequence, in enqueue order. sequence_number restarts per innings, so only balls of the
 * oldest queued ball's innings (the one that conflicted) are renumbered; later innings keep their own numbering
 * (a later innings that conflicts too surfaces as the next onConflict, once the older one has flushed).
 * Call it only after onConflict and a refetch of the server's balls for that innings: renumbering without the
 * server's current max would manufacture conflicts. Returns how many were renumbered.
 */
export async function resequenceQueue(matchId: string, nextSequence: number): Promise<number> {
  const rows = await all(matchId)
  if (rows.length === 0) return 0
  const innings = rows.filter((b) => b.inningsId === rows[0].inningsId)
  for (const [i, b] of innings.entries()) await store({ ...b, expectedSequence: nextSequence + i })
  return innings.length
}

type Run = { hooks: FlushHooks[]; dirty: boolean; promise: Promise<FlushResult> }
const runs = new Map<string, Run>()

/**
 * Replays one match's queued balls (the lock is per match) oldest first, strictly one at a time, through
 * record_ball, re-reading the queue after each ball so balls enqueued mid-flush are sent too. Each success
 * (or idempotent replay) is removed. Pauses (item kept, nothing after it sent) on SEQUENCE_CONFLICT →
 * onConflict, NOT_LOCK_HOLDER → onLockLost, or any other error → onError. An undone ball (INVALID_BALL /
 * UNDONE) is dropped. Other matches' items are never sent, so a pause never blocks them.
 * A call made while a flush of the match is running joins it: it gets the same result, and its hooks receive
 * every outcome from then on (onRecorded for later balls, and the pause hook). The running flush keeps the
 * sessionId it started with.
 */
export function flushQueue(db: Db, matchId: string, sessionId: string, hooks: FlushHooks): Promise<FlushResult> {
  const running = runs.get(matchId)
  if (running) {
    const same = running.hooks.findIndex((h) => h === hooks || (hooks.key != null && h.key === hooks.key))
    if (same >= 0) running.hooks[same] = hooks
    else running.hooks.push(hooks)
    running.dirty = true
    return running.promise
  }
  const run = { hooks: [hooks], dirty: false } as unknown as Run
  runs.set(matchId, run)
  run.promise = runFlush(db, matchId, sessionId, run)
  return run.promise
}

async function runFlush(db: Db, matchId: string, sessionId: string, run: Run): Promise<FlushResult> {
  const each = (f: (h: FlushHooks) => void) => { for (const h of [...run.hooks]) f(h) }
  const attempted = new Set<string>() // a ball whose removal failed is not resent in this run
  try {
    for (;;) {
      run.dirty = false
      const item = (await all(matchId)).find((b) => !attempted.has(b.id))
      if (!item) {
        if (run.dirty) continue // someone enqueued + joined while we read: look again
        return 'done' // synchronous from here to runs.delete, so no caller can join a finished run
      }
      attempted.add(item.id)
      let row: BallRow
      try {
        row = await recordBall(db, item.ball, item.expectedSequence, sessionId)
      } catch (raw) {
        const e = toDbError(raw)
        if (isUndoneBall(e)) {
          await remove(item.id)
          continue
        }
        if (isDbError(e, 'NOT_LOCK_HOLDER')) each((h) => h.onLockLost())
        else if (isDbError(e, 'SEQUENCE_CONFLICT')) {
          const max = conflictCurrentMax(e)
          each((h) => h.onConflict(max))
        } else each((h) => h.onError?.(e))
        return 'paused'
      }
      await remove(item.id)
      each((h) => h.onRecorded?.(row))
    }
  } finally {
    runs.delete(matchId)
  }
}

/**
 * Discards one match's queued balls (e.g. "discard unsynced balls" after INNINGS_NOT_IN_PROGRESS once the match
 * finished); with no matchId, every match's. Returns how many were removed.
 */
export async function clearQueue(matchId?: string): Promise<number> {
  const n = (await all(matchId)).length
  memoryQueue = matchId ? memoryQueue.filter((b) => b.matchId !== matchId) : []
  const d = await getDb()
  if (d) {
    try {
      if (matchId) await d.pendingBalls.where('matchId').equals(matchId).delete()
      else await d.pendingBalls.clear()
    } catch { /* ignore */ }
  }
  return n
}
