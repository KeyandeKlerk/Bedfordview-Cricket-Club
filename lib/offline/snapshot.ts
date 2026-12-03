import type { Table } from 'dexie'

/**
 * The scorer's last known server state per match, kept on the device so a page reopened offline (served by the
 * service worker's cached copy, public/sw.js) starts from the latest synced balls rather than from whatever the
 * cached page was rendered with. Unsynced balls are not part of it: they live in the offline queue (./queue).
 * A page rendered by the server (online) always starts from its own props and overwrites the snapshot.
 */
export type ScorerSnapshot<S = unknown> = {
  matchId: string
  savedAt: number
  state: S
}

let memory = new Map<string, ScorerSnapshot>()

type SnapshotDb = { snapshots: Table<ScorerSnapshot, string> }
let dexie: SnapshotDb | null = null

async function getDb(): Promise<SnapshotDb | null> {
  if (dexie) return dexie
  try {
    const { default: Dexie } = await import('dexie')
    const database = new Dexie('BCCScorerSnapshots')
    database.version(1).stores({ snapshots: 'matchId' })
    dexie = database as unknown as SnapshotDb
    return dexie
  } catch {
    return null
  }
}

export async function saveSnapshot<S>(snapshot: ScorerSnapshot<S>): Promise<void> {
  memory.set(snapshot.matchId, snapshot)
  const d = await getDb()
  if (!d) return
  try { await d.snapshots.put(snapshot) } catch { /* memory copy only */ }
}

export async function loadSnapshot<S>(matchId: string): Promise<ScorerSnapshot<S> | null> {
  const d = await getDb()
  if (d) {
    try {
      const row = await d.snapshots.get(matchId)
      if (row) return row as ScorerSnapshot<S>
    } catch { /* fall back to memory */ }
  }
  return (memory.get(matchId) as ScorerSnapshot<S> | undefined) ?? null
}

/** Sign-out: the snapshots hold the signed-in scorer's view of their matches. */
export async function clearSnapshots(): Promise<void> {
  memory = new Map()
  const d = await getDb()
  if (!d) return
  try { await d.snapshots.clear() } catch { /* nothing stored */ }
}

/**
 * True when the current page is the service worker's offline copy: public/sw.js adds
 * `<meta name="offline-shell" content="<path>">` to it. The marker stays in the document after a client-side
 * navigation, so it only counts while its path is the current one. Browser-only (call from an effect).
 */
export function servedFromOfflineShell(): boolean {
  try {
    const marker = document.querySelector<HTMLMetaElement>('meta[name="offline-shell"]')
    return !!marker && marker.content === location.pathname.replace(/\/$/, '')
  } catch {
    return false
  }
}
