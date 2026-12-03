// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { clearSnapshots, loadSnapshot, saveSnapshot, servedFromOfflineShell, type ScorerSnapshot } from '../snapshot'

const snap = (_n: number, state = { balls: 3 }): ScorerSnapshot<{ balls: number }> =>
  ({ matchId: 'm1', savedAt: 1, state })

beforeEach(async () => { await clearSnapshots() })

describe('scorer snapshot', () => {
  it('round-trips per match and clears on sign-out', async () => {
    await saveSnapshot(snap(100))
    await saveSnapshot({ ...snap(200, { balls: 5 }), matchId: 'm2' })
    expect((await loadSnapshot<{ balls: number }>('m1'))?.state.balls).toBe(3)
    expect((await loadSnapshot<{ balls: number }>('m2'))?.state.balls).toBe(5)
    await saveSnapshot(snap(100, { balls: 4 }))
    expect((await loadSnapshot<{ balls: number }>('m1'))?.state.balls).toBe(4)
    await clearSnapshots()
    expect(await loadSnapshot('m1')).toBeNull()
  })

  it('only the offline copy of the current page counts as served from the offline shell', () => {
    const marker = (content: string | null) => {
      document.head.querySelectorAll('meta[name="offline-shell"]').forEach((m) => m.remove())
      if (content == null) return
      const m = document.createElement('meta')
      m.name = 'offline-shell'
      m.content = content
      document.head.appendChild(m)
    }
    history.replaceState(null, '', '/admin/matches/m1/score')
    marker('/admin/matches/m1/score')
    expect(servedFromOfflineShell()).toBe(true)
    marker(null)
    expect(servedFromOfflineShell()).toBe(false) // rendered by the server
    marker('/admin/matches/m2/score')
    expect(servedFromOfflineShell()).toBe(false) // a client-side navigation since
    marker(null)
  })
})
