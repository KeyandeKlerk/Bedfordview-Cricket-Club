'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isDbError, toDbError } from '@/lib/db/errors'
import {
  acceptHandover as acceptHandoverRpc, acquireLock, getScorerSessionId, getScoringStatus, releaseLock, renewLock,
} from '@/lib/db/scoring'
import type { Db } from '@/lib/db/types'

export type LockStatus =
  | 'disabled'       // not scoring (club read-only, match finished): no lock taken
  | 'acquiring'
  | 'held'
  | 'held_by_other'  // LOCK_HELD on mount
  | 'lost'           // NOT_LOCK_HOLDER on a write or renew
  | 'error'
export type LockState = { status: LockStatus; holder: string | null; message?: string }

export const RENEW_MS = 30_000

// Lock RPCs run one at a time per tab, so a release from an unmount (React StrictMode remounts, fast route
// changes) can never land after the next mount's acquire and silently drop the lock.
let chain: Promise<unknown> = Promise.resolve()
function serial<T>(op: () => Promise<T>): Promise<T> {
  const p = chain.then(op, op)
  chain = p.catch(() => undefined)
  return p
}

/**
 * The scoring lock for one match (spec §7.6): acquire on mount with the per-tab session id, renew every 30 s,
 * release on `pagehide` and unmount (re-acquire when the page comes back from the bfcache). LOCK_HELD →
 * `held_by_other` with the holder's name; NOT_LOCK_HOLDER (from a renew, or reported by a write through
 * `markLost`) → `lost`, and the holder's name is looked up.
 */
export function useScorerLock(db: Db, matchId: string, enabled: boolean) {
  const [state, setState] = useState<LockState>({ status: enabled ? 'acquiring' : 'disabled', holder: null })
  const sessionRef = useRef<string | null>(null)
  const heldRef = useRef(false)

  const sessionId = useCallback((): string => {
    if (!sessionRef.current) sessionRef.current = getScorerSessionId()
    return sessionRef.current
  }, [])

  const holderName = useCallback(async (): Promise<string | null> => {
    try {
      return (await getScoringStatus(db, matchId))?.scorer_display_name ?? null
    } catch {
      return null
    }
  }, [db, matchId])

  const markLost = useCallback(() => {
    if (!heldRef.current && state.status === 'lost') return
    heldRef.current = false
    setState({ status: 'lost', holder: null })
    void holderName().then((holder) => setState((s) => (s.status === 'lost' ? { ...s, holder } : s)))
  }, [holderName, state.status])

  const acquire = useCallback(async (isCancelled: () => boolean = () => false): Promise<boolean> => {
    const sid = sessionId()
    try {
      await serial(() => acquireLock(db, matchId, sid))
      // Unmounted meanwhile: no release here — a remount (React StrictMode, fast navigation) re-acquires with
      // the same per-tab session, and a release queued now would land after it. An abandoned lock expires in 2 min.
      if (isCancelled()) return false
      heldRef.current = true
      setState({ status: 'held', holder: null })
      return true
    } catch (raw) {
      if (isCancelled()) return false
      const e = toDbError(raw)
      if (e.code === 'LOCK_HELD') {
        const named = e.detail?.match(/ by (.+)\.$/)?.[1] ?? null
        setState({ status: 'held_by_other', holder: named })
        if (!named) void holderName().then((holder) => setState((s) => (s.status === 'held_by_other' ? { ...s, holder } : s)))
      } else {
        setState({ status: 'error', holder: null, message: e.message })
      }
      return false
    }
  }, [db, matchId, sessionId, holderName])

  /** "Request handover": take the lock if the holder has handed it to this user. */
  const acceptHandover = useCallback(async (): Promise<{ ok: boolean; message?: string }> => {
    try {
      await serial(() => acceptHandoverRpc(db, matchId, sessionId()))
      heldRef.current = true
      setState({ status: 'held', holder: null })
      return { ok: true }
    } catch (raw) {
      const e = toDbError(raw)
      if (e.code === 'INVALID_TRANSITION' || e.code === 'FORBIDDEN') {
        return { ok: false, message: 'No handover is waiting for you yet. Ask the current scorer to hand scoring over to you (Match options → Hand over scoring), then try again.' }
      }
      return { ok: false, message: e.message }
    }
  }, [db, matchId, sessionId])

  /** The server released the lock (complete_match / abandon_match): stop renewing without a release call. */
  const stop = useCallback(() => {
    heldRef.current = false
    setState({ status: 'disabled', holder: null })
  }, [])

  // The renew timer outlives renders; give it the current markLost.
  const markLostRef = useRef(markLost)
  useEffect(() => { markLostRef.current = markLost }, [markLost])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    // acquire sets state only after the RPC settles (subscribing to an external system).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void acquire(() => cancelled)

    const timer = setInterval(() => {
      if (!heldRef.current) return
      const sid = sessionId()
      serial(() => renewLock(db, matchId, sid)).catch((raw) => {
        if (heldRef.current && isDbError(toDbError(raw), 'NOT_LOCK_HOLDER')) markLostRef.current()
        // other failures (offline): keep trying; the lock lasts 2 minutes without a heartbeat
      })
    }, RENEW_MS)

    const release = () => {
      if (!heldRef.current) return
      heldRef.current = false
      const sid = sessionId()
      void serial(() => releaseLock(db, matchId, sid)).catch(() => undefined)
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && !cancelled) void acquire(() => cancelled)
    }
    window.addEventListener('pagehide', release)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('pagehide', release)
      window.removeEventListener('pageshow', onPageShow)
      release()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, db, matchId])

  /** "Try again" after LOCK_HELD / a lost lock (e.g. the holder's lock expired). */
  const retry = useCallback(() => {
    setState((s) => ({ ...s, status: 'acquiring' }))
    return acquire()
  }, [acquire])

  return { ...state, sessionId, markLost, acquire: retry, acceptHandover, stop }
}
