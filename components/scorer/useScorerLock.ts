'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isDbError, toDbError } from '@/lib/db/errors'
import { watchDuplicateTab } from './tabGuard'
import {
  acceptHandover as acceptHandoverRpc, acquireLock, getScorerSessionId, getScoringStatus, releaseLock, releaseLockOnUnload, renewLock,
} from '@/lib/db/scoring'
import type { Db } from '@/lib/db/types'

export type LockStatus =
  | 'disabled'       // not scoring (club read-only, match finished): no lock taken
  | 'acquiring'
  | 'held'
  | 'held_by_other'  // LOCK_HELD on mount
  | 'lost'           // NOT_LOCK_HOLDER on a write or renew
  | 'error'
/** `self`: the holder is this user's own other tab or device (LOCK_HELD with SELF_HELD), not another scorer. */
export type LockState = { status: LockStatus; holder: string | null; message?: string; self?: boolean }

/** acquire_scoring_lock's LOCK_HELD detail when the caller's own other session holds the lock. */
export const SELF_HELD = 'Scoring is in progress in your other tab or device.'

export const RENEW_MS = 30_000

// Lock RPCs run one at a time per tab, so a release from an unmount (React StrictMode remounts, fast route
// changes) can never land after the next mount's acquire and silently drop the lock.
let chain: Promise<unknown> = Promise.resolve()
function serial<T>(op: () => Promise<T>): Promise<T> {
  const p = chain.then(op, op)
  chain = p.catch(() => undefined)
  return p
}

// Mounted scorer pages per match (this tab). An acquire that settles after its page unmounted releases the lock
// only when no other page of the match is mounted (a StrictMode / fast remount re-acquires with the same session).
const mounted = new Map<string, number>()

/**
 * The scoring lock for one match (spec §7.6): acquire on mount with the per-tab session id, renew every 30 s,
 * release on `pagehide` and unmount (re-acquire when the page comes back from the bfcache). LOCK_HELD →
 * `held_by_other` with the holder's name.
 *
 * NOT_LOCK_HOLDER does not by itself mean another scorer took over: after more than 2 minutes without a heartbeat
 * (offline, sleeping phone) assert_lock_holder rejects the session, yet renew_scoring_lock still revives an expired
 * lock nobody else took. So `markLost` (from a renew, a write or the queue) first tries `revive` — renew, then
 * acquire — and only drops to `lost` (looking up the holder) when that fails.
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

  const lockHeldBy = useCallback((detail: string | undefined, status: 'held_by_other' | 'lost') => {
    heldRef.current = false
    if (detail === SELF_HELD) { setState({ status, holder: null, self: true }); return }
    const named = detail?.match(/ by (.+)\.$/)?.[1] ?? null
    setState({ status, holder: named })
    if (!named) void holderName().then((holder) => setState((s) => (s.status === status ? { ...s, holder } : s)))
  }, [holderName])

  /**
   * Re-establish this session's lock: renew (revives an expired lock nobody took), else acquire (the reaper
   * removed it). True when held. A network failure leaves the state alone (still held as far as we know).
   */
  const revive = useCallback(async (): Promise<boolean> => {
    const sid = sessionId()
    // A revive that lands after the page unmounted must not leave the lock held for the 2-minute expiry (the
    // unmount's own release may already have run before an acquire fallback re-took it).
    const settled = (): boolean => {
      if (mounted.get(matchId)) {
        heldRef.current = true
        setState({ status: 'held', holder: null })
        return true
      }
      heldRef.current = false
      void serial(() => releaseLock(db, matchId, sid)).catch(() => undefined)
      return false
    }
    try {
      await serial(() => renewLock(db, matchId, sid))
      return settled()
    } catch (raw) {
      const e = toDbError(raw)
      if (e.code !== 'NOT_LOCK_HOLDER') return heldRef.current
    }
    try {
      await serial(() => acquireLock(db, matchId, sid))
      return settled()
    } catch (raw) {
      const e = toDbError(raw)
      if (e.code === 'LOCK_HELD') lockHeldBy(e.detail, 'lost')
      else if (e.code !== 'UNKNOWN') { heldRef.current = false; setState({ status: 'lost', holder: null }) }
      return false
    }
  }, [db, matchId, sessionId, lockHeldBy])

  // One revive at a time: concurrent NOT_LOCK_HOLDER reports (queue, renew, a write) share it.
  const reviving = useRef<Promise<boolean> | null>(null)

  /**
   * A write, the queue or a renew got NOT_LOCK_HOLDER: try to revive the lock; only if that fails go read-only
   * (`lost`, with the holder's name). Resolves true when the lock is held again (the caller may retry).
   */
  const markLost = useCallback((): Promise<boolean> => {
    if (!reviving.current) {
      reviving.current = revive().then((held) => {
        if (!held) {
          heldRef.current = false
          setState((s) => (s.status === 'lost' ? s : { status: 'lost', holder: null }))
          void holderName().then((holder) => setState((s) => (s.status === 'lost' && !s.holder ? { ...s, holder } : s)))
        }
        return held
      }).finally(() => { reviving.current = null })
    }
    return reviving.current
  }, [revive, holderName])

  /**
   * The lock was revived (renew/acquire succeeded) yet the server still refuses this session's write with
   * NOT_LOCK_HOLDER: the revive's "held" was wrong (another session took it in between, or the renew only
   * failed on the network). Go read-only and look up who holds it, instead of showing "held" under that error.
   */
  const declareLost = useCallback(() => {
    heldRef.current = false
    setState({ status: 'lost', holder: null })
    void holderName().then((holder) => setState((s) => (s.status === 'lost' && !s.holder ? { ...s, holder } : s)))
  }, [holderName])

  const acquire = useCallback(async (isCancelled: () => boolean = () => false): Promise<boolean> => {
    const sid = sessionId()
    try {
      await serial(() => acquireLock(db, matchId, sid))
      if (isCancelled()) {
        // Unmounted meanwhile. If another page of this match is mounted (StrictMode / fast remount: same session)
        // it holds the lock now, so leave it; otherwise release it rather than leave it held for 2 minutes.
        if (!mounted.get(matchId)) void serial(() => releaseLock(db, matchId, sid)).catch(() => undefined)
        return false
      }
      heldRef.current = true
      setState({ status: 'held', holder: null })
      return true
    } catch (raw) {
      if (isCancelled()) return false
      const e = toDbError(raw)
      if (e.code === 'LOCK_HELD') {
        lockHeldBy(e.detail, 'held_by_other')
      } else {
        setState({ status: 'error', holder: null, message: e.message })
      }
      return false
    }
  }, [db, matchId, sessionId, lockHeldBy])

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
    mounted.set(matchId, (mounted.get(matchId) ?? 0) + 1)
    // acquire sets state only after the RPC settles (subscribing to an external system).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void acquire(() => cancelled)

    const timer = setInterval(() => {
      if (!heldRef.current) return
      const sid = sessionId()
      serial(() => renewLock(db, matchId, sid)).catch((raw) => {
        if (heldRef.current && isDbError(toDbError(raw), 'NOT_LOCK_HOLDER')) void markLostRef.current()
        // other failures (offline): keep trying; the lock lasts 2 minutes without a heartbeat
      })
    }, RENEW_MS)

    // The access token for the unload release, kept current (INITIAL_SESSION fires on subscribe, then refreshes).
    let accessToken: string | null = null
    const { data: authSub } = db.auth.onAuthStateChange((_event, session) => { accessToken = session?.access_token ?? null })

    // On pagehide the release goes out as a keepalive request the browser still sends while the page unloads (a
    // supabase-js call would be cancelled, leaving the lock held for 2 minutes). The fallback is the server's
    // 2-minute lock expiry (and the reaper), and a re-opened tab keeps its sessionStorage session id, so its acquire
    // takes the same session's lock back immediately.
    const release = (e?: Event) => {
      if (!heldRef.current) return
      heldRef.current = false
      const sid = sessionId()
      if (e?.type === 'pagehide' && accessToken) releaseLockOnUnload(matchId, sid, accessToken)
      else void serial(() => releaseLock(db, matchId, sid)).catch(() => undefined)
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && !cancelled) void acquire(() => cancelled)
    }
    // A duplicated tab shares this tab's sessionStorage session id: the later one takes its own id and re-acquires
    // (refused with LOCK_HELD, so it is read-only) instead of both tabs scoring under one session.
    const stopGuard = watchDuplicateTab(matchId, sessionId, () => {
      if (cancelled) return
      heldRef.current = false
      sessionRef.current = crypto.randomUUID()
      void acquire(() => cancelled)
    })
    window.addEventListener('pagehide', release)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      cancelled = true
      mounted.set(matchId, (mounted.get(matchId) ?? 1) - 1)
      clearInterval(timer)
      authSub.subscription.unsubscribe()
      stopGuard()
      window.removeEventListener('pagehide', release)
      window.removeEventListener('pageshow', onPageShow)
      release()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, db, matchId])

  // Unmount flag for acquires started outside the mount effect ("Try again").
  const unmountedRef = useRef(false)
  useEffect(() => {
    unmountedRef.current = false
    return () => { unmountedRef.current = true }
  }, [])

  /** "Try again" after LOCK_HELD / a lost lock (e.g. the holder's lock expired). */
  const retry = useCallback(() => {
    setState((s) => ({ ...s, status: 'acquiring' }))
    return acquire(() => unmountedRef.current)
  }, [acquire])

  return { ...state, sessionId, markLost, declareLost, revive, acquire: retry, acceptHandover, stop }
}
