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
function stubDb(respond: (args: { ball: { id: string }; expected_sequence: number; session_id: string }) => RpcResult | Promise<RpcResult>) {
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

async function enqueue(id: string, seq: number, matchId = 'm1', inningsId = 'i1', extra: Record<string, unknown> = {}) {
  return q.enqueueBall({
    matchId, inningsId, expectedSequence: seq,
    ball: { id, innings_id: inningsId, batter_id: 'a', non_striker_id: 'b', bowler_id: 'c', runs_off_bat: seq, ...extra },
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

  it('reenqueue_keeps_original_age', async () => {
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(1000); await enqueue('b1', 1)
    now.mockReturnValue(2000); await enqueue('b2', 2)
    // Attach an annotation to b1 before it synced: same id, later clock.
    now.mockReturnValue(3000); await enqueue('b1', 1, 'm1', 'i1', { shot_type: 'drive' })
    now.mockRestore()
    const rows = await q.listQueued('m1')
    expect(rows.map((r) => r.id)).toEqual(['b1', 'b2'])
    expect(rows[0].enqueuedAt).toBe(1000)
    expect(rows[0].ball).toMatchObject({ shot_type: 'drive' })
    const { db, calls } = stubDb(ok)
    expect(await q.flushQueue(db, 'm1', 'sess', hooks())).toBe('done')
    expect(calls.map((c) => c.id)).toEqual(['b1', 'b2'])
  })

  it('reenqueue_allowed_at_cap', async () => {
    for (let i = 0; i < 300; i++) await enqueue(`c${i}`, i + 1)
    expect(await enqueue('new', 301)).toEqual({ warned: false, blocked: true })
    const r = await enqueue('c5', 6, 'm1', 'i1', { shot_type: 'pull' })
    expect(r.blocked).toBe(false)
    expect(await q.pendingCount('m1')).toBe(300)
    expect((await q.listQueued('m1')).find((b) => b.id === 'c5')?.ball).toMatchObject({ shot_type: 'pull' })
  }, 20000)

  it('enqueue_during_flush_is_sent', async () => {
    await enqueue('b1', 1)
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    let started!: () => void
    const firstCall = new Promise<void>((r) => { started = r })
    const { db, calls } = stubDb(async (a) => {
      if (a.ball.id === 'b1') { started(); await gate }
      return ok(a)
    })
    const h1 = hooks()
    const p1 = q.flushQueue(db, 'm1', 'sess', h1)
    await firstCall
    await enqueue('b2', 2)
    const h2 = hooks()
    const p2 = q.flushQueue(db, 'm1', 'sess', h2)
    release()
    expect(await Promise.all([p1, p2])).toEqual(['done', 'done'])
    expect(calls.map((c) => c.id)).toEqual(['b1', 'b2'])
    expect(await q.pendingCount('m1')).toBe(0)
    expect(h1.onRecorded.mock.calls.map((c) => c[0].id)).toEqual(['b1', 'b2'])
    expect(h2.onRecorded.mock.calls.map((c) => c[0].id)).toEqual(['b1', 'b2'])
    // A flush after the run finished starts a new one.
    await enqueue('b3', 3)
    expect(await q.flushQueue(db, 'm1', 'sess', hooks())).toBe('done')
    expect(calls.map((c) => c.id)).toEqual(['b1', 'b2', 'b3'])
  })

  it('joined_callers_receive_pause_outcome', async () => {
    for (const [code, detail, hook] of [
      ['NOT_LOCK_HOLDER', 'lost', 'onLockLost'],
      ['SEQUENCE_CONFLICT', 'Expected sequence 2; current max is 5.', 'onConflict'],
      ['INVALID_BALL', 'all_out: x', 'onError'],
    ] as const) {
      await q.clearQueue()
      await enqueue('b1', 1)
      await enqueue('b2', 2)
      let release!: () => void
      const gate = new Promise<void>((r) => { release = r })
      let started!: () => void
      const firstCall = new Promise<void>((r) => { started = r })
      const { db } = stubDb(async (a) => {
        if (a.ball.id === 'b1') { started(); await gate; return ok(a) }
        return p0001(code, detail)
      })
      const h1 = hooks()
      const h2 = hooks()
      const p1 = q.flushQueue(db, 'm1', 'sess', h1)
      await firstCall
      const p2 = q.flushQueue(db, 'm1', 'sess', h2)
      release()
      expect(await Promise.all([p1, p2])).toEqual(['paused', 'paused'])
      for (const h of [h1, h2]) {
        expect(h[hook]).toHaveBeenCalledTimes(1)
        expect(h.onRecorded.mock.calls.map((c) => c[0].id)).toEqual(['b1'])
      }
      if (hook === 'onConflict') expect(h2.onConflict).toHaveBeenCalledWith(5)
      if (hook === 'onError') expect(h2.onError.mock.calls[0][0].code).toBe('INVALID_BALL')
      expect(await q.pendingCount('m1')).toBe(1)
    }
  })

  it('resequence_queue_renumbers_from_next', async () => {
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(1000); await enqueue('b1', 5)
    now.mockReturnValue(2000); await enqueue('b2', 6)
    now.mockReturnValue(3000); await enqueue('b3', 7)
    now.mockReturnValue(4000); await enqueue('n1', 1, 'm1', 'i2') // next innings: own numbering, untouched
    now.mockReturnValue(1500); await enqueue('x1', 5, 'm2')
    now.mockRestore()
    expect(await q.resequenceQueue('m1', 10)).toBe(3)
    expect((await q.listQueued('m1')).map((b) => [b.id, b.expectedSequence, b.enqueuedAt])).toEqual([
      ['b1', 10, 1000], ['b2', 11, 2000], ['b3', 12, 3000], ['n1', 1, 4000],
    ])
    expect((await q.listQueued('m2'))[0].expectedSequence).toBe(5)
    expect(await q.resequenceQueue('empty', 1)).toBe(0)
    const { db, calls } = stubDb(ok)
    expect(await q.flushQueue(db, 'm1', 'sess', hooks())).toBe('done')
    expect(calls.map((c) => [c.id, c.expected_sequence])).toEqual([['b1', 10], ['b2', 11], ['b3', 12], ['n1', 1]])
  })

  it('warns_from_250_and_blocks_at_300_across_matches', async () => {
    for (let i = 1; i <= 249; i++) expect((await enqueue(`w${i}`, i)).warned).toBe(false)
    expect(await enqueue('w250', 250)).toEqual({ warned: true, blocked: false })
    for (let i = 251; i <= 299; i++) await enqueue(`w${i}`, i, 'm2', 'i9') // the cap is per device, not per match
    expect(await enqueue('w300', 300, 'm2', 'i9')).toEqual({ warned: true, blocked: false })
    expect(await enqueue('w301', 301, 'm3', 'i3')).toEqual({ warned: false, blocked: true })
    expect(await q.pendingCount('m3')).toBe(0) // a blocked ball is not stored
    expect((await q.listQueued('m1')).length + (await q.listQueued('m2')).length).toBe(300)
  }, 60000)

  it('same_hooks_joined_twice_get_each_outcome_once', async () => {
    await enqueue('b1', 1)
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    let started!: () => void
    const firstCall = new Promise<void>((r) => { started = r })
    const { db } = stubDb(async (a) => { started(); await gate; return ok(a) })
    const h = hooks()
    const p1 = q.flushQueue(db, 'm1', 'sess', h)
    await firstCall
    const p2 = q.flushQueue(db, 'm1', 'sess', h)
    const p3 = q.flushQueue(db, 'm1', 'sess', h)
    release()
    await Promise.all([p1, p2, p3])
    expect(h.onRecorded).toHaveBeenCalledTimes(1)
  })

  it('hooks_with_the_same_key_replace_each_other_latest_wins', async () => {
    await enqueue('b1', 1)
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    let started!: () => void
    const firstCall = new Promise<void>((r) => { started = r })
    const { db } = stubDb(async (a) => { started(); await gate; return ok(a) })
    const first = { ...hooks(), key: 'shell' }
    const second = { ...hooks(), key: 'shell' }
    const other = { ...hooks(), key: 'other' }
    const p1 = q.flushQueue(db, 'm1', 'sess', first)
    await firstCall
    const p2 = q.flushQueue(db, 'm1', 'sess', second)
    const p3 = q.flushQueue(db, 'm1', 'sess', other)
    release()
    await Promise.all([p1, p2, p3])
    expect(first.onRecorded).not.toHaveBeenCalled()
    expect(second.onRecorded).toHaveBeenCalledTimes(1)
    expect(other.onRecorded).toHaveBeenCalledTimes(1)
  })

  it('resequence_only_touches_the_oldest_innings_and_a_later_conflict_follows_up', async () => {
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(1000); await enqueue('a1', 3, 'm1', 'i1')
    now.mockReturnValue(2000); await enqueue('b1', 1, 'm1', 'i2')
    now.mockReturnValue(3000); await enqueue('b2', 2, 'm1', 'i2')
    now.mockRestore()
    expect(await q.resequenceQueue('m1', 4)).toBe(1)
    const { db } = stubDb((a) => (a.ball.id === 'b1' ? p0001('SEQUENCE_CONFLICT', 'Expected sequence 1; current max is 2.') : ok(a)))
    const h = hooks()
    expect(await q.flushQueue(db, 'm1', 'sess', h)).toBe('paused')
    expect(h.onRecorded.mock.calls.map((c) => c[0].id)).toEqual(['a1'])
    expect(h.onConflict).toHaveBeenCalledWith(2)
    // The caller refetches innings i2 and renumbers: now i2 is the oldest queued innings.
    expect(await q.resequenceQueue('m1', 3)).toBe(2)
    expect((await q.listQueued('m1')).map((b) => [b.id, b.expectedSequence])).toEqual([['b1', 3], ['b2', 4]])
  })
})
