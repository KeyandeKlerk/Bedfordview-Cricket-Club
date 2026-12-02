// fake-indexeddb/auto MUST be imported before anything that touches Dexie (Dexie captures the IDB globals once).
import 'fake-indexeddb/auto'

import { describe, it, expect, beforeEach, vi } from 'vitest'
import * as q from '../queue'
import type { Db } from '@/lib/db/types'

beforeEach(async () => {
  await q.clearQueue()
})

type RpcResult = { data: unknown; error: unknown }

/** Stub db whose rpc('record_ball') answers from `respond`, recording each call. */
function stubDb(respond: (args: { ball: { id: string }; expected_sequence: number; session_id: string }) => RpcResult) {
  const calls: Array<{ id: string; expected_sequence: number; session_id: string }> = []
  const db = {
    rpc: vi.fn(async (name: string, args: { ball: { id: string }; expected_sequence: number; session_id: string }) => {
      if (name !== 'record_ball') throw new Error(`unexpected rpc ${name}`)
      calls.push({ id: args.ball.id, expected_sequence: args.expected_sequence, session_id: args.session_id })
      return respond(args)
    }),
  }
  return { db: db as unknown as Db, calls }
}

const ok = (args: { ball: { id: string }; expected_sequence: number }): RpcResult =>
  ({ data: { id: args.ball.id, sequence_number: args.expected_sequence }, error: null })
const p0001 = (code: string, details: string): RpcResult => ({ data: null, error: { code: 'P0001', message: code, details } })

function hooks() {
  return { onRecorded: vi.fn(), onConflict: vi.fn(), onLockLost: vi.fn(), onError: vi.fn() }
}

async function enqueue(id: string, seq: number, matchId = 'm1') {
  return q.enqueueBall({
    matchId, inningsId: 'i1', expectedSequence: seq,
    ball: { id, innings_id: 'i1', batter_id: 'a', non_striker_id: 'b', bowler_id: 'c', runs_off_bat: seq },
  })
}

describe('offline queue', () => {
  it('flush_replays_in_order', async () => {
    await enqueue('b1', 1)
    await enqueue('b2', 2)
    await enqueue('b3', 3)
    const { db, calls } = stubDb(ok)
    const h = hooks()
    expect(await q.flushQueue(db, 'm1', 'sess', h)).toBe('done')
    expect(calls).toEqual([
      { id: 'b1', expected_sequence: 1, session_id: 'sess' },
      { id: 'b2', expected_sequence: 2, session_id: 'sess' },
      { id: 'b3', expected_sequence: 3, session_id: 'sess' },
    ])
    expect(h.onRecorded.mock.calls.map((c) => c[0].id)).toEqual(['b1', 'b2', 'b3'])
    expect(await q.pendingCount('m1')).toBe(0)
  })

  it('flush_stops_on_not_lock_holder', async () => {
    await enqueue('b1', 1)
    await enqueue('b2', 2)
    await enqueue('b3', 3)
    const { db, calls } = stubDb((a) => (a.ball.id === 'b2' ? p0001('NOT_LOCK_HOLDER', 'lost') : ok(a)))
    const h = hooks()
    expect(await q.flushQueue(db, 'm1', 'sess', h)).toBe('paused')
    expect(calls.map((c) => c.id)).toEqual(['b1', 'b2']) // b3 never sent
    expect(h.onLockLost).toHaveBeenCalledTimes(1)
    expect(h.onConflict).not.toHaveBeenCalled()
    expect(await q.pendingCount('m1')).toBe(2) // b2 and b3 kept
    expect((await q.listQueued('m1')).map((x) => x.id)).toEqual(['b2', 'b3'])
  })

  it('flush_stops_on_sequence_conflict', async () => {
    await enqueue('b1', 1)
    await enqueue('b2', 2)
    const { db, calls } = stubDb(() => p0001('SEQUENCE_CONFLICT', 'Expected sequence 1; current max is 4.'))
    const h = hooks()
    expect(await q.flushQueue(db, 'm1', 'sess', h)).toBe('paused')
    expect(calls.map((c) => c.id)).toEqual(['b1'])
    expect(h.onConflict).toHaveBeenCalledWith(4)
    expect(h.onLockLost).not.toHaveBeenCalled()
    expect(await q.pendingCount('m1')).toBe(2)
  })

  it('flush_drops_undone_ball_and_continues', async () => {
    await enqueue('b1', 1)
    await enqueue('b2', 1)
    const { db, calls } = stubDb((a) => (a.ball.id === 'b1' ? p0001('INVALID_BALL', 'UNDONE: This ball was undone') : ok(a)))
    const h = hooks()
    expect(await q.flushQueue(db, 'm1', 'sess', h)).toBe('done')
    expect(calls.map((c) => c.id)).toEqual(['b1', 'b2'])
    expect(await q.pendingCount('m1')).toBe(0)
  })

  it('flush_pauses_and_keeps_item_on_other_errors', async () => {
    await enqueue('b1', 1)
    const { db } = stubDb(() => ({ data: null, error: { message: 'TypeError: fetch failed' } }))
    const h = hooks()
    expect(await q.flushQueue(db, 'm1', 'sess', h)).toBe('paused')
    expect(h.onError).toHaveBeenCalledTimes(1)
    expect(h.onError.mock.calls[0][0].code).toBe('UNKNOWN')
    expect(await q.pendingCount('m1')).toBe(1)
    // A rejected (non-UNDONE) ball also pauses rather than being dropped.
    const bad = stubDb(() => p0001('INVALID_BALL', 'all_out: The batting side is all out.'))
    expect(await q.flushQueue(bad.db, 'm1', 'sess', hooks())).toBe('paused')
    expect(await q.pendingCount('m1')).toBe(1)
  })

  it('pending_count_tracks_queue', async () => {
    expect(await q.pendingCount('m1')).toBe(0)
    await enqueue('b1', 1)
    await enqueue('b2', 2)
    await enqueue('x1', 1, 'm2')
    expect(await q.pendingCount('m1')).toBe(2)
    expect(await q.pendingCount('m2')).toBe(1)
    // Re-enqueuing the same ball id replaces, not duplicates.
    await enqueue('b2', 2)
    expect(await q.pendingCount('m1')).toBe(2)
    await q.flushQueue(stubDb(ok).db, 'm1', 'sess', hooks())
    expect(await q.pendingCount('m1')).toBe(0)
    expect(await q.pendingCount('m2')).toBe(1)
  })

  it('flush_is_scoped_to_match', async () => {
    await enqueue('a1', 1, 'mA')
    await enqueue('b1', 1, 'mB')
    await enqueue('a2', 2, 'mA')
    await enqueue('b2', 2, 'mB')
    // Match A has lost its lock: A pauses on its first ball, B is untouched by that pause.
    const lost = stubDb((a) => (a.ball.id.startsWith('a') ? p0001('NOT_LOCK_HOLDER', 'lost') : ok(a)))
    const hA = hooks()
    expect(await q.flushQueue(lost.db, 'mA', 'sessA', hA)).toBe('paused')
    expect(lost.calls.map((c) => c.id)).toEqual(['a1'])
    expect(hA.onLockLost).toHaveBeenCalledTimes(1)
    const hB = hooks()
    expect(await q.flushQueue(lost.db, 'mB', 'sessB', hB)).toBe('done')
    expect(lost.calls.map((c) => c.id)).toEqual(['a1', 'b1', 'b2'])
    expect(lost.calls.filter((c) => c.id.startsWith('b')).every((c) => c.session_id === 'sessB')).toBe(true)
    expect(hB.onLockLost).not.toHaveBeenCalled()
    expect(await q.pendingCount('mA')).toBe(2)
    expect(await q.pendingCount('mB')).toBe(0)
  })

  it('list_queued_is_per_match_oldest_first', async () => {
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(3000); await enqueue('late', 2)
    now.mockReturnValue(1000); await enqueue('early', 1)
    now.mockReturnValue(2000); await enqueue('other', 1, 'm2')
    now.mockRestore()
    const rows = await q.listQueued('m1')
    expect(rows.map((r) => r.id)).toEqual(['early', 'late'])
    expect(rows[0]).toMatchObject({ matchId: 'm1', inningsId: 'i1', expectedSequence: 1, enqueuedAt: 1000, ball: { id: 'early' } })
    expect((await q.listQueued('m2')).map((r) => r.id)).toEqual(['other'])
    expect(await q.listQueued('nope')).toEqual([])
  })

  it('clear_queue_discards_one_match_and_returns_count', async () => {
    await enqueue('b1', 1)
    await enqueue('b2', 2)
    await enqueue('x1', 1, 'm2')
    expect(await q.clearQueue('m1')).toBe(2)
    expect(await q.pendingCount('m1')).toBe(0)
    expect(await q.pendingCount('m2')).toBe(1)
    expect(await q.clearQueue('m1')).toBe(0)
    expect(await q.clearQueue()).toBe(1)
  })

  it('enqueue_reports_cap', async () => {
    expect(await enqueue('b1', 1)).toEqual({ warned: false, blocked: false })
  })

  it('concurrent_flushes_share_one_pass', async () => {
    await enqueue('b1', 1)
    const { db, calls } = stubDb(ok)
    const [a, b] = await Promise.all([q.flushQueue(db, 'm1', 'sess', hooks()), q.flushQueue(db, 'm1', 'sess', hooks())])
    expect([a, b]).toEqual(['done', 'done'])
    expect(calls).toHaveLength(1)
  })
})
