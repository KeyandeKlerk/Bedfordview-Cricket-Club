import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { anonDb, loadAdminEnv, serviceDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import {
  deleteAlbum, galleryObjectPath, listAlbumTags, listPublicAlbums, listPublicAlbumsForMatch, listPublicPhotos,
  saveAlbum, setPhotosPublished, updatePhoto, uploadPhoto,
} from '@/lib/db/gallery'
import type { PreparedImage } from '@/lib/gallery/image'
import { tag } from '../e2e/helpers/db'

// A real 1x1 JPEG: the bytes the anon fetches below are checked, not just the status code.
const JPEG = Uint8Array.from(atob(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='), (c) => c.charCodeAt(0))
const img = (): PreparedImage => ({ full: new Blob([JPEG], { type: 'image/jpeg' }), thumb: new Blob([JPEG], { type: 'image/jpeg' }), width: 1, height: 1 })

let url = ''
let anonKey = ''
const ids = { players: [] as string[], albums: [] as string[] }

async function newPlayer(first: string, opts: { junior?: boolean; consent?: 'self' | 'guardian' | 'other' } = {}) {
  const svc = serviceDb()
  const { data, error } = await svc.from('players').insert({ first_name: first, last_name: `Gallery${tag()}`, is_junior: !!opts.junior, is_active: true }).select('id, last_name').single()
  if (error) throw error
  ids.players.push(data.id)
  if (opts.consent) {
    const { data: g } = await svc.auth.admin.listUsers({ perPage: 1000 })
    const user = (email: string) => g.users.find((u) => u.email === email)!.id
    const given = opts.consent === 'guardian' ? user('guardian@local.test') : user('player@local.test')
    if (opts.consent === 'guardian') await svc.from('player_guardians').insert({ guardian_user_id: given, player_id: data.id })
    const r = await svc.from('consents').insert({ subject_player_id: data.id, given_by_user_id: given, kind: 'photo', version: 'v1' })
    if (r.error) throw r.error
  }
  return { id: data.id as string, last: data.last_name as string }
}

/** Fetches a gallery object the way a browser could: through the Storage REST API with the anon key. */
async function anonFetch(path: string, route: 'object' | 'public' | 'authenticated' = 'object') {
  const base = route === 'object' ? 'object' : route === 'public' ? 'object/public' : 'object/authenticated'
  return fetch(`${url}/storage/v1/${base}/gallery/${path}`, { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } })
}

beforeAll(async () => {
  loadAdminEnv()
  url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
})

afterAll(async () => {
  const coach = await signInAs('coach')
  for (const a of ids.albums) await deleteAlbum(coach, a).catch(() => undefined)
  const svc = serviceDb()
  await svc.from('players').delete().in('id', ids.players)
})

describe('gallery', () => {
  it('only_published_consented_photos_are_fetchable_anonymously_and_withdrawal_is_immediate', async () => {
    const coach = await signInAs('coach')
    const svc = serviceDb()
    const ok = await newPlayer('Okay', { consent: 'self' })
    const none = await newPlayer('Nope')
    const kid = await newPlayer('Kiddo', { junior: true, consent: 'guardian' })
    const album = await saveAlbum(coach, { title: `IT album ${tag()}`, is_published: false })
    ids.albums.push(album)

    const clear = await uploadPhoto(coach, album, img(), 'Cleared photo')
    const blocked = await uploadPhoto(coach, album, img(), 'Blocked photo')
    const junior = await uploadPhoto(coach, album, img(), 'Junior photo')
    const untagged = await uploadPhoto(coach, album, img(), 'Untagged photo')
    await updatePhoto(coach, clear, 'Cleared photo', 'A caption', [ok.id])
    await updatePhoto(coach, blocked, 'Blocked photo', null, [ok.id, none.id])
    await updatePhoto(coach, junior, 'Junior photo', null, [kid.id])
    const path = (p: string, size: 'full' | 'thumb' = 'full') => galleryObjectPath(album, p, size)

    // Drafts: nothing anonymous, by any route.
    expect((await anonFetch(path(clear))).status).toBeGreaterThanOrEqual(400)
    expect(await listPublicAlbums(anonDb())).not.toContainEqual(expect.objectContaining({ album: expect.objectContaining({ id: album }) }))
    expect(await listPublicPhotos(anonDb(), album)).toEqual([])

    // Published photos in an unpublished album are still hidden; publishing the album shows the allowed ones only.
    expect(await setPhotosPublished(coach, [clear, blocked, junior, untagged], true)).toBe(4)
    expect((await anonFetch(path(clear))).status).toBeGreaterThanOrEqual(400)
    await saveAlbum(coach, { id: album, title: 'IT album', is_published: true })

    const res = await anonFetch(path(clear))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('image/jpeg')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG)
    expect((await anonFetch(path(clear, 'thumb'))).status).toBe(200)
    expect((await anonFetch(path(junior))).status).toBe(200)
    expect((await anonFetch(path(untagged))).status).toBe(200)
    for (const route of ['object', 'public', 'authenticated'] as const) {
      const r = await anonFetch(path(blocked), route)
      expect(r.status, `blocked via ${route}`).toBeGreaterThanOrEqual(400)
    }
    // A bucket marked private has no public URL at all.
    expect((await anonFetch(path(clear), 'public')).status).toBeGreaterThanOrEqual(400)

    // The table, the public view and the names follow the same rule; junior names follow junior_display.
    const shown = await listPublicPhotos(anonDb(), album)
    expect(shown.map((p) => p.alt_text).sort()).toEqual(['Cleared photo', 'Junior photo', 'Untagged photo'])
    expect(shown.find((p) => p.alt_text === 'Cleared photo')!.people).toEqual([`Okay ${ok.last}`])
    expect(shown.find((p) => p.alt_text === 'Junior photo')!.people).toEqual([`Kiddo ${kid.last.slice(0, 1)}.`])
    const direct = await anonDb().from('gallery_photos').select('id').eq('album_id', album)
    expect(direct.data!.map((r) => r.id).sort()).toEqual([clear, junior, untagged].sort())
    expect((await anonDb().from('gallery_photo_players').select('*')).error).toBeTruthy()
    expect((await listPublicAlbums(anonDb())).find((a) => a.album.id === album)?.photoCount).toBe(3)

    // Staff see why a published photo is hidden.
    const tags = await listAlbumTags(coach, album)
    expect(tags.find((t) => t.photo_id === blocked && t.player_id === none.id)?.is_cleared).toBe(false)
    expect(tags.find((t) => t.photo_id === clear)?.is_cleared).toBe(true)

    // Withdrawing consent takes the photo down on the very next request.
    const { error } = await svc.from('consents').update({ withdrawn_at: new Date().toISOString() }).eq('subject_player_id', ok.id).eq('kind', 'photo')
    expect(error).toBeNull()
    expect((await anonFetch(path(clear))).status).toBeGreaterThanOrEqual(400)
    expect((await anonFetch(path(clear, 'thumb'))).status).toBeGreaterThanOrEqual(400)
    expect((await listPublicPhotos(anonDb(), album)).map((p) => p.alt_text).sort()).toEqual(['Junior photo', 'Untagged photo'])

    // Staff can still preview everything; a non-staff member and anon cannot manage.
    const preview = await coach.storage.from('gallery').download(path(blocked))
    expect(preview.error).toBeNull()
    await expect(saveAlbum(await signInAs('player'), { title: 'x', is_published: false })).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    await expect(saveAlbum(anonDb(), { title: 'x', is_published: false })).rejects.toBeTruthy()
    expect((await anonDb().storage.from('gallery').upload(`${album}/${crypto.randomUUID()}.jpg`, new Blob([JPEG]), { contentType: 'image/jpeg' })).error).toBeTruthy()
  })

  it('upload_failures_leave_no_files_and_deleting_removes_them', async () => {
    const coach = await signInAs('coach')
    const album = await saveAlbum(coach, { title: `IT album b ${tag()}`, is_published: true })
    ids.albums.push(album)
    // A too-long description is refused by the database; the uploaded files must be cleaned up.
    await expect(uploadPhoto(coach, album, img(), 'x'.repeat(301))).rejects.toSatisfy((e) => isDbError(e, 'INVALID_INPUT'))
    const left = await coach.storage.from('gallery').list(album)
    expect(left.data ?? []).toHaveLength(0)

    const p = await uploadPhoto(coach, album, img(), 'Delete me')
    await setPhotosPublished(coach, [p], true)
    expect((await anonFetch(galleryObjectPath(album, p, 'full'))).status).toBe(200)
    await deleteAlbum(coach, album)
    expect((await anonFetch(galleryObjectPath(album, p, 'full'))).status).toBeGreaterThanOrEqual(400)
    const gone = await serviceDb().storage.from('gallery').list(album)
    expect(gone.data ?? []).toHaveLength(0)
  })

  it('albums_link_to_matches_and_appear_on_the_match', async () => {
    const coach = await signInAs('coach')
    const { data: match } = await serviceDb().from('matches').select('id').limit(1).single()
    const album = await saveAlbum(coach, { title: `IT album c ${tag()}`, match_id: match!.id, is_published: true })
    ids.albums.push(album)
    const p = await uploadPhoto(coach, album, img(), 'Match photo')
    expect(await listPublicAlbumsForMatch(anonDb(), match!.id)).toEqual([])  // nothing published yet
    await setPhotosPublished(coach, [p], true)
    const linked = await listPublicAlbumsForMatch(anonDb(), match!.id)
    expect(linked.find((a) => a.album.id === album)?.photoCount).toBe(1)
  })
})
