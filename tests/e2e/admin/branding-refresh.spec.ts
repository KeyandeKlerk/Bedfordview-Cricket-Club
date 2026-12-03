import { test, expect, type Browser } from '@playwright/test'
import { serviceDb, tag } from '../helpers/db'
import { ANON_STATE, authFile } from '../helpers/personas'

/** P2-18: club branding is cached across requests; saving settings drops the cache so every visitor sees it. */
let original = ''

/** Save the club name through the app: the only path that also drops the cached branding. */
async function saveNameViaUi(browser: Browser, name: string) {
  const ctx = await browser.newContext({ storageState: authFile('admin') })
  const page = await ctx.newPage()
  await page.goto('/admin/settings')
  await page.getByLabel('Club Name').fill(name)
  await page.getByRole('button', { name: 'Save Settings' }).click()
  await expect(page.locator('nav').first()).toContainText(name)
  await ctx.close()
}

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('club_settings').select('name').single()
  if (error) throw error
  original = data.name
})

test.afterAll(async ({ browser }) => {
  // Always restore through the UI (even if the test failed midway) so no later spec sees a stale cached name.
  await saveNameViaUi(browser, original)
})

test('saving the club name updates the nav for an anonymous visitor straight away', async ({ browser }) => {
  const name = `CSP Club ${tag()}`
  const anon = await browser.newContext({ storageState: ANON_STATE })
  const visitor = await anon.newPage()
  await visitor.goto('/') // primes the cache with the current name
  await expect(visitor.locator('nav').first()).not.toContainText(name)

  await saveNameViaUi(browser, name)
  const { data } = await serviceDb().from('club_settings').select('name').single()
  expect(data?.name).toBe(name)

  await visitor.reload()
  await expect(visitor.locator('nav').first()).toContainText(name)
  await anon.close()
})
