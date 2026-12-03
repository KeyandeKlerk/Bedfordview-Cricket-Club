import { describe, expect, it, vi } from 'vitest'
import { DbError, isDbError, unwrapCount } from '../errors'
import { allPages } from '../paging'
import { updatePlayer, listClaims, listPlayersByIds, countPendingPlayers } from '../people'
import { uploadImage } from '../content'
import { getSession } from '../session'
import { listMyOrders, listProducts } from '../commerce'
import { listLiveMatches, countWins } from '../cricket'
import { seasonBatting, careerBatting, overScoring } from '../stats'
import { fakeDb, opsOf } from './fakeDb'

const ok = (data: unknown) => ({ data, error: null })
const UUID = '11111111-1111-4111-8111-111111111111'

describe('zero-row updates', () => {
  it('updatePlayer_maps_zero_rows_to_FORBIDDEN_like_every_other_update', async () => {
    const { db } = fakeDb(() => ok([]))
    await expect(updatePlayer(db, UUID, { is_active: true })).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })
})

describe('allPages / counts', () => {
  it('allPages_reads_until_a_short_page', async () => {
    const page = vi.fn(async (n: number) => (n < 2 ? Array(100).fill(n) : [9]))
    expect(await allPages(page)).toHaveLength(201)
    expect(page).toHaveBeenCalledTimes(3)
  })
  it('unwrapCount_throws_or_returns_count', () => {
    expect(unwrapCount({ count: 7, error: null })).toBe(7)
    expect(unwrapCount({ count: null, error: null })).toBe(0)
    expect(() => unwrapCount({ count: null, error: { code: '42501', message: 'x' } })).toThrow(DbError)
  })
  it('countWins_surfaces_errors', async () => {
    const { db } = fakeDb(() => ({ count: null, error: { code: '42501', message: 'denied' } }))
    await expect(countWins(db)).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })
  it('countPendingPlayers_uses_a_count_query', async () => {
    const { db, calls } = fakeDb(() => ({ count: 250, error: null }))
    expect(await countPendingPlayers(db)).toBe(250)
    expect(opsOf(calls[0], 'select')[0]).toEqual(['id', { count: 'exact', head: true }])
  })
  it('listLiveMatches_pages_past_100', async () => {
    const { db } = fakeDb((c) => {
      if (c.table === 'matches') {
        const [a] = opsOf(c, 'range')[0] as [number]
        return ok(Array.from({ length: a === 0 ? 100 : 5 }, (_, i) => ({ id: `m${a}-${i}` })))
      }
      return ok([])
    })
    expect(await listLiveMatches(db)).toHaveLength(105)
  })
  it('listProducts_pages_past_100', async () => {
    const { db, calls } = fakeDb((c) => ok(Array(opsOf(c, 'range')[0][0] === 0 ? 100 : 3).fill({})))
    expect(await listProducts(db)).toHaveLength(103)
    expect(calls).toHaveLength(2)
  })
  it('listPlayersByIds_batches_and_dedupes', async () => {
    const ids = Array.from({ length: 130 }, (_, i) => `id${i}`)
    const { db, calls } = fakeDb(() => ok([]))
    await listPlayersByIds(db, [...ids, ...ids])
    expect(calls).toHaveLength(2)
    expect((opsOf(calls[0], 'in')[0][1] as string[]).length).toBe(100)
  })
  it('listClaims_filters_by_user', async () => {
    const { db, calls } = fakeDb(() => ok([]))
    await listClaims(db, { status: 'pending', userId: UUID })
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', UUID], ['status', 'pending']])
  })
})

describe('listMyOrders', () => {
  const auth = { auth: { getUser: async () => ({ data: { user: { id: UUID } }, error: null }) } }
  it('filters_by_user_only_without_player_ids', async () => {
    const { db, calls } = fakeDb(() => ok([]), auth)
    await listMyOrders(db)
    expect(opsOf(calls[0], 'eq')).toEqual([['user_id', UUID]])
  })
  it('includes_own_player_and_dependant_orders', async () => {
    const dep = '22222222-2222-4222-8222-222222222222'
    const { db, calls } = fakeDb(() => ok([]), auth)
    await listMyOrders(db, { playerIds: [dep, 'not-a-uuid'] })
    expect(opsOf(calls[0], 'or')[0][0]).toBe(`user_id.eq.${UUID},player_id.in.(${dep})`)
  })
})

describe('getSession', () => {
  it('makes_one_verified_auth_call_and_no_getSession', async () => {
    const getUser = vi.fn(async () => ({ data: { user: { id: UUID, email: 'a@b.c' } }, error: null }))
    const getSessionFn = vi.fn()
    const { db } = fakeDb((c) => (c.table === 'players' ? ok({ id: 'p1' }) : ok([])), {
      auth: { getUser, getSession: getSessionFn },
      rpc: async () => ok(['coach']),
    })
    const s = await getSession(db)
    expect(s).toMatchObject({ userId: UUID, playerId: 'p1', capabilities: ['coach'] })
    expect(getUser).toHaveBeenCalledTimes(1)
    expect(getSessionFn).not.toHaveBeenCalled()
  })
  it('returns_an_empty_session_when_signed_out', async () => {
    const { db } = fakeDb(() => ok([]), { auth: { getUser: async () => ({ data: { user: null }, error: { name: 'AuthSessionMissingError' } }) } })
    expect((await getSession(db)).userId).toBeNull()
  })
})

describe('uploadImage', () => {
  const mk = (uploadError: unknown = null) => {
    const upload = vi.fn(async () => ({ error: uploadError }))
    const db = {
      auth: { getUser: async () => ({ data: { user: { id: UUID } }, error: null }) },
      storage: { from: () => ({ upload, getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn/${p}` } }) }) },
    }
    return { db: db as never, upload }
  }
  it('derives_the_extension_from_the_mime_type_only', async () => {
    const { db, upload } = mk()
    const file = new File(['x'], 'evil.php', { type: 'image/png' })
    const url = await uploadImage(db, 'news-images', file)
    expect(url).toMatch(new RegExp(`^https://cdn/${UUID}/\\d+-[a-z0-9]+\\.png$`))
    expect(upload).toHaveBeenCalledWith(expect.stringMatching(/\.png$/), file, { contentType: 'image/png' })
  })
  it('rejects_unknown_mime_types_even_with_a_friendly_file_name', async () => {
    const { db, upload } = mk()
    await expect(uploadImage(db, 'news-images', new File(['x'], 'a.jpg', { type: 'application/pdf' }))).rejects.toSatisfy((e) => isDbError(e, 'INVALID_INPUT'))
    await expect(uploadImage(db, 'news-images', new File(['x'], 'a.jpg'))).rejects.toBeInstanceOf(DbError)
    expect(upload).not.toHaveBeenCalled()
  })
  it('requires_a_signed_in_user_and_maps_storage_errors', async () => {
    const anon = { auth: { getUser: async () => ({ data: { user: null }, error: null }) } } as never
    await expect(uploadImage(anon, 'news-images', new Blob(['x'], { type: 'image/jpeg' }))).rejects.toSatisfy((e) => isDbError(e, 'NOT_AUTHENTICATED'))
    const { db } = mk({ status: 401, message: 'nope' })
    await expect(uploadImage(db, 'news-images', new Blob(['x'], { type: 'image/jpeg' }))).rejects.toSatisfy((e) => isDbError(e, 'NOT_AUTHENTICATED'))
  })
})

describe('stats filters', () => {
  it('passes_only_the_dimensions_a_view_supports', async () => {
    const { db, calls } = fakeDb(() => ok([]))
    await seasonBatting(db, { seasonId: 's1', playerId: 'p1' })
    await careerBatting(db, { playerId: 'p1' })
    await overScoring(db, { seasonId: 's1', competitionId: 'c1' })
    expect(opsOf(calls[0], 'eq')).toEqual([['season_id', 's1']])
    expect(opsOf(calls[1], 'eq')).toEqual([])
    expect(opsOf(calls[2], 'eq')).toEqual([['season_id', 's1'], ['competition_id', 'c1']])
  })
  it('does_not_accept_a_season_filter_on_career_views_at_the_type_level', () => {
    const { db } = fakeDb(() => ok([]))
    // @ts-expect-error career views have no season_id column
    void careerBatting(db, { seasonId: 's1' })
  })
})
