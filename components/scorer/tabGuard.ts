/**
 * Duplicate-tab detection for the scorer session id. The id lives in sessionStorage, which browsers COPY when a
 * tab is duplicated, so two tabs can end up scoring the same match under one session and both pass the lock
 * check. Every scorer tab answers pings for the session it holds; a tab that hears an answer from another tab
 * for its own session id is the duplicate and must take a fresh one (it then meets LOCK_HELD and goes read-only).
 */
const CHANNEL = 'bcc-scorer-tabs'
const TAB_ID = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random())

type Msg = { type: 'ping' | 'pong'; matchId: string; sid: string; tab: string }

/** Starts answering and sending pings. `onDuplicate` fires once, when another tab already holds `getSid()`. Returns stop. */
export function watchDuplicateTab(matchId: string, getSid: () => string, onDuplicate: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined
  let channel: BroadcastChannel
  try { channel = new BroadcastChannel(CHANNEL) } catch { return () => undefined }
  let fired = false
  channel.onmessage = (ev: MessageEvent<Msg>) => {
    const m = ev.data
    if (!m || m.matchId !== matchId || m.tab === TAB_ID || m.sid !== getSid()) return
    if (m.type === 'ping') channel.postMessage({ type: 'pong', matchId, sid: m.sid, tab: TAB_ID } satisfies Msg)
    else if (!fired) { fired = true; onDuplicate() }
  }
  channel.postMessage({ type: 'ping', matchId, sid: getSid(), tab: TAB_ID } satisfies Msg)
  return () => { channel.onmessage = null; channel.close() }
}
