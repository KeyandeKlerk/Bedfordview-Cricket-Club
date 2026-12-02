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

/**
 * Queue a ball for replay. Re-enqueuing the same ball id replaces it.
 * { warned } from QUEUE_WARN_THRESHOLD queued balls; { blocked } (nothing stored) at QUEUE_HARD_CAP.
 */
export async function enqueueBall(input: EnqueueInput): Promise<{ warned: boolean; blocked: boolean }> {
  const count = (await all()).length // the cap is per device, across matches
  if (count >= QUEUE_HARD_CAP) return { warned: false, blocked: true }
  const row: QueuedBall = {
    id: input.ball.id, matchId: input.matchId, inningsId: input.inningsId,
    ball: input.ball, expectedSequence: input.expectedSequence, enqueuedAt: Date.now(),
  }
  const d = await getDb()
  let stored = false
  if (d) {
    try { await d.pendingBalls.put(row); stored = true } catch { /* fall back to memory */ }
  }
  if (!stored) memoryQueue = [...memoryQueue.filter((b) => b.id !== row.id), row]
  return { warned: count + 1 >= QUEUE_WARN_THRESHOLD, blocked: false }
}

const inFlight = new Map<string, Promise<FlushResult>>()

/**
 * Replays one match's queued balls (the lock is per match) oldest first, strictly one at a time, through
 * record_ball. Each success (or idempotent replay) is removed. Pauses (item kept, nothing after it sent) on
 * SEQUENCE_CONFLICT → onConflict, NOT_LOCK_HOLDER → onLockLost, or any other error → onError. An undone ball
 * (INVALID_BALL / UNDONE) is dropped. Other matches' items are never sent, so a pause never blocks them.
 * A flush already running for the match is shared: a concurrent call gets its result and its hooks are not called.
 */
export function flushQueue(db: Db, matchId: string, sessionId: string, hooks: FlushHooks): Promise<FlushResult> {
  let p = inFlight.get(matchId)
  if (!p) {
    p = runFlush(db, matchId, sessionId, hooks).finally(() => inFlight.delete(matchId))
    inFlight.set(matchId, p)
  }
  return p
}

async function runFlush(db: Db, matchId: string, sessionId: string, hooks: FlushHooks): Promise<FlushResult> {
  for (const item of await all(matchId)) {
    let row: BallRow
    try {
      row = await recordBall(db, item.ball, item.expectedSequence, sessionId)
    } catch (raw) {
      const e = toDbError(raw)
      if (isUndoneBall(e)) {
        await remove(item.id)
        continue
      }
      if (isDbError(e, 'NOT_LOCK_HOLDER')) hooks.onLockLost()
      else if (isDbError(e, 'SEQUENCE_CONFLICT')) hooks.onConflict(conflictCurrentMax(e))
      else hooks.onError?.(e)
      return 'paused'
    }
    await remove(item.id)
    hooks.onRecorded?.(row)
  }
  return 'done'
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
