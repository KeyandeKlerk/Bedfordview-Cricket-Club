import { test, expect, type Browser } from '@playwright/test'
import { serviceDb } from '../helpers/db'
import { ANON_STATE, authFile } from '../helpers/personas'

/** The admin uploads the club logo (club-assets bucket) instead of pasting a URL; every visitor sees it in the nav. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
let original: string | null = null

async function settingsPage(browser: Browser) {
  const ctx = await browser.newContext({ storageState: authFile('admin') })
  const page = await ctx.newPage()
  await page.goto('/admin/settings')
  return { ctx, page }
}

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('club_settings').select('logo_url').single()
  if (error) throw error
  original = data.logo_url
})

test.afterAll(async ({ browser }) => {
  // Restore the row, then save once through the UI so the cached branding is dropped too.
  const { error } = await serviceDb().from('club_settings').update({ logo_url: original }).not('id', 'is', null)
  if (error) throw error
  const { ctx, page } = await settingsPage(browser)
  await page.getByRole('button', { name: 'Save Settings' }).click()
  await expect(page.getByText('Settings saved successfully.')).toBeVisible()
  await ctx.close()
})

test('admin uploads a logo; it is stored in club-assets and shown in the nav', async ({ browser }) => {
  const { ctx, page } = await settingsPage(browser)
  await page.getByLabel('Logo', { exact: true }).setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.getByAltText('Logo preview')).toBeVisible()
  await page.getByRole('button', { name: 'Save Settings' }).click()

  await expect.poll(async () => (await serviceDb().from('club_settings').select('logo_url').single()).data?.logo_url ?? '')
    .toContain('/storage/v1/object/public/club-assets/')
  await ctx.close()

  const anon = await browser.newContext({ storageState: ANON_STATE })
  const visitor = await anon.newPage()
  await visitor.goto('/')
  const logo = visitor.locator('nav .nav-logo img').first() // decorative: the link is named by the club name
  await expect(logo).toBeVisible()
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  await anon.close()
})
