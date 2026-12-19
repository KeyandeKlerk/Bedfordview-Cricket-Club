import { act, renderHook, waitFor } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const s = vi.hoisted(() => ({ caps: ['admin'], teams: null as string[] | null }))
const m = vi.hoisted(() => ({ listEditablePlayerIds: vi.fn(), getPlayerPrivate: vi.fn(), setPlayerDateOfBirth: vi.fn(), updatePlayer: vi.fn() }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'),
  useClubStatus: () => ({ readOnly: false }),
  useSession: () => ({ capabilities: s.caps, coachedTeamIds: s.teams }),
}))
vi.mock('@/lib/db/age-groups', () => ({
  listPlayerAgeGroups: async () => new Map(),
  getAgeSettings: async () => ({ bands: [], cutoffMonth: 9, cutoffDay: 1 }),
}))
vi.mock('@/lib/db/people', () => ({
  archivePlayer: vi.fn(), countPendingPlayers: async () => 0, createPlayer: vi.fn(), listPlayersAdmin: async () => [],
  setPlayerActive: vi.fn(), ...m,
}))

import { usePlayersAdmin } from '../usePlayersAdmin'
import type { Player } from '@/lib/db/people'

const player = (id: string) => ({ id, first_name: 'P', last_name: id, is_junior: false }) as unknown as Player

async function mount() {
  const hook = renderHook(() => usePlayersAdmin())
  await waitFor(() => expect(hook.result.current.loading).toBe(false))
  return hook.result
}

describe('usePlayersAdmin: date of birth (P4-15)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.updatePlayer.mockImplementation(async (_db, id) => player(id))
  })

  it('a slow load for a player whose form was closed never lands in the next player’s form', async () => {
    let resolveA!: (v: unknown) => void
    m.getPlayerPrivate.mockImplementation((_db: unknown, id: string) =>
      id === 'a' ? new Promise(r => { resolveA = r }) : Promise.resolve({ date_of_birth: '2012-02-02' }))
    const r = await mount()
    act(() => r.current.openEdit(player('a')))
    act(() => r.current.closeModal())
    await act(async () => r.current.openEdit(player('b')))
    expect(r.current.dob).toBe('2012-02-02')
    await act(async () => resolveA({ date_of_birth: '1980-01-01' }))
    expect(r.current.dob).toBe('2012-02-02')
  })

  it('writes the date of birth only when it changed', async () => {
    m.getPlayerPrivate.mockResolvedValue({ date_of_birth: '2012-02-02' })
    const r = await mount()
    await act(async () => r.current.openEdit(player('a')))
    await act(async () => r.current.handleSave())
    expect(m.updatePlayer).toHaveBeenCalled()
    expect(m.setPlayerDateOfBirth).not.toHaveBeenCalled()

    await act(async () => r.current.openEdit(player('a')))
    act(() => r.current.setDob('2013-03-03'))
    await act(async () => r.current.handleSave())
    expect(m.setPlayerDateOfBirth).toHaveBeenCalledWith({}, 'a', '2013-03-03')
  })
})

describe('usePlayersAdmin: a coach limited to their own teams', () => {
  it('may change only the players the server names; nobody before it has answered', async () => {
    s.caps = ['coach']; s.teams = ['first']
    let answer: (ids: string[]) => void = () => {}
    m.listEditablePlayerIds.mockReturnValue(new Promise(r => { answer = r }))
    const pa = await mount()
    expect(pa.current.canChange(player('mine'))).toBe(false)
    await act(async () => answer(['mine']))
    expect(pa.current.canChange(player('mine'))).toBe(true)
    expect(pa.current.canChange(player('theirs'))).toBe(false)
    expect(pa.current.roNew.disabled).toBe(false)
    s.caps = ['admin']; s.teams = null
  })
})
