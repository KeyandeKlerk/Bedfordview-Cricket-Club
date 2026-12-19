import { test, expect, type Locator, type Page } from '@playwright/test'
import { serviceDb, signInAs, tag } from '../helpers/db'
import { ANON_STATE } from '../helpers/personas'
import { deleteAlbum } from '@/lib/db/gallery'

/**
 * Gallery journey: an admin creates an album, uploads three photos (resized in the browser), tags a consented and a
 * non-consented player, publishes; an anonymous visitor then sees only the photos that are allowed, can use the
 * lightbox with the keyboard, cannot fetch the blocked image, and a consent withdrawal takes a photo down at once.
 */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
const file = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG })

const run = tag()
const ok = { first: 'Consent', last: `Given${run}` }
const no = { first: 'Never', last: `Asked${run}` }
const players: string[] = []
let albumId = ''

test.beforeAll(async () => {
  const svc = serviceDb()
  const { data: users } = await svc.auth.admin.listUsers({ perPage: 1000 })
  const playerUser = users.users.find((u) => u.email === 'player@local.test')!.id
  for (const p of [ok, no]) {
    const { data, error } = await svc.from('players').insert({ first_name: p.first, last_name: p.last, is_active: true }).select('id').single()
    if (error) throw error
    players.push(data.id)
  }
  const { error } = await svc.from('consents').insert({ subject_player_id: players[0], given_by_user_id: playerUser, kind: 'photo', version: 'v1' })
  if (error) throw error
})

test.afterAll(async () => {
  if (albumId) await deleteAlbum(await signInAs('coach'), albumId).catch(() => undefined)
  await serviceDb().from('players').delete().in('id', players)
})

async function tagPlayers(card: Locator, page: Page, who: { first: string; last: string }[], saveLabel: string) {
  await card.getByText(/Players in this photo/).click()
  for (const p of who) {
    await card.getByRole('searchbox').fill(p.last)
    await card.getByRole('checkbox', { name: `${p.first} ${p.last}` }).check()
  }
  await card.getByRole('button', { name: saveLabel }).click()
  await expect(card.getByRole('button', { name: saveLabel })).toBeDisabled()
  void page
}

test('admin builds an album; the public sees only consented photos and the lightbox works by keyboard', async ({ page, browser }) => {
  await page.goto('/admin/gallery')
  await page.getByLabel('Title').fill(`E2E album ${run}`)
  await page.getByRole('button', { name: 'Create album' }).click()
  await page.waitForURL(/\/admin\/gallery\/[0-9a-f-]{36}$/)
  albumId = page.url().split('/').pop()!

  await expect(page.getByText('Tag every recognisable player')).toBeVisible()
  await page.getByLabel(/Choose photos/).setInputFiles([file('one.png'), file('two.png'), file('three.png')])
  await expect(page.getByTestId('photo-card')).toHaveCount(3)
  await expect(page.getByText('3 photos uploaded as drafts')).toBeVisible()

  const cards = page.getByTestId('photo-card')
  await tagPlayers(cards.nth(0), page, [ok], 'Save Photo 1')
  await tagPlayers(cards.nth(1), page, [ok, no], 'Save Photo 2')
  // The second photo is held back once the album is live: the manager says who is missing consent.
  await page.getByRole('button', { name: 'Publish all', exact: true }).click()
  await expect(page.getByText('3 photos published.')).toBeVisible()
  await expect(cards.nth(2).getByText('No one tagged')).toBeVisible()

  // Reordering: move photo 3 up and back (accessible buttons, no drag).
  await cards.nth(2).getByRole('button', { name: 'Move Photo 3 earlier' }).click()
  await expect(cards.nth(1).getByLabel('Description (alt text)')).toHaveValue('three')
  await cards.nth(1).getByRole('button', { name: 'Move Photo 2 later' }).click()
  await expect(cards.nth(2).getByLabel('Description (alt text)')).toHaveValue('three')

  await page.getByRole('button', { name: 'Publish album', exact: true }).click()
  await expect(page.getByText('Album published')).toBeVisible()
  await expect(cards.nth(1).getByText(`no photo consent from ${no.first} ${no.last}`)).toBeVisible()

  // ── an anonymous visitor ─────────────────────────────────────────────────────────────────────────
  const ctx = await browser.newContext({ storageState: ANON_STATE })
  const visitor = await ctx.newPage()
  await visitor.goto('/news?view=photos')
  await visitor.getByRole('link', { name: new RegExp(`E2E album ${run}`) }).click()
  await expect(visitor.getByRole('heading', { name: `E2E album ${run}` })).toBeVisible()
  const thumbs = visitor.getByRole('button', { name: /^Open photo/ })
  await expect(thumbs).toHaveCount(2)
  await expect(thumbs.nth(0)).toHaveAccessibleName(/one/)
  await expect(thumbs.nth(1)).toHaveAccessibleName(/three/)
  for (const i of [0, 1]) {
    await expect.poll(() => thumbs.nth(i).locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  }

  // The blocked photo's file is not served to the public (it is a 404, not a hidden element).
  const { data: blocked } = await serviceDb().from('gallery_photos').select('id').eq('album_id', albumId).eq('alt_text', 'two').single()
  expect((await visitor.request.get(`/gallery/img/${albumId}/${blocked!.id}.jpg`)).status()).toBe(404)
  expect((await visitor.request.get(`/gallery/img/${albumId}/${blocked!.id}-thumb.jpg`)).status()).toBe(404)
  const { data: shown } = await serviceDb().from('gallery_photos').select('id').eq('album_id', albumId).eq('alt_text', 'one').single()
  const served = await visitor.request.get(`/gallery/img/${albumId}/${shown!.id}.jpg`)
  expect(served.status()).toBe(200)
  expect(served.headers()['cache-control']).toContain('private')
  expect(await visitor.getByText('Consent Given').count()).toBe(0)

  // Lightbox: keyboard navigation, Escape, focus back on the thumbnail.
  await thumbs.nth(0).focus()
  await visitor.keyboard.press('Enter')
  const dialog = visitor.getByRole('dialog', { name: 'Photo 1 of 2' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('img', { name: 'one' })).toBeVisible()
  await expect(dialog.getByText(`In this photo: ${ok.first} ${ok.last}`)).toBeVisible()
  await visitor.keyboard.press('ArrowRight')
  await expect(visitor.getByRole('dialog', { name: 'Photo 2 of 2' }).getByRole('img', { name: 'three' })).toBeVisible()
  await visitor.keyboard.press('ArrowRight')
  await expect(visitor.getByRole('dialog', { name: 'Photo 1 of 2' })).toBeVisible()
  await visitor.keyboard.press('ArrowLeft')
  await expect(visitor.getByRole('dialog', { name: 'Photo 2 of 2' })).toBeVisible()
  await visitor.keyboard.press('Escape')
  await expect(visitor.getByRole('dialog')).toHaveCount(0)
  await expect(thumbs.nth(0)).toBeFocused()

  // Withdrawing consent hides the photo of that player on the next load, and its file stops being served.
  const { error } = await serviceDb().from('consents').update({ withdrawn_at: new Date().toISOString() }).eq('subject_player_id', players[0])
  expect(error).toBeNull()
  await visitor.reload()
  await expect(thumbs).toHaveCount(1)
  await expect(thumbs.nth(0)).toHaveAccessibleName(/three/)
  expect((await visitor.request.get(`/gallery/img/${albumId}/${shown!.id}.jpg`)).status()).toBe(404)
  await ctx.close()

  // The staff preview still works for the hidden photo (admin sees drafts and blocked photos).
  const preview = await page.request.get(`/gallery/img/${albumId}/${shown!.id}.jpg`)
  expect(preview.status()).toBe(200)
})
