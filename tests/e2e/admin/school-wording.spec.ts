import { test, expect, type Browser } from '@playwright/test'
import { serviceDb } from '../helpers/db'
import { ANON_STATE, authFile } from '../helpers/personas'

/** Roadmap 3.1: a school reads "school" and "learner"; cricket still says "player". Nothing else changes. */
async function saveType(browser: Browser, type: 'club' | 'school') {
  const ctx = await browser.newContext({ storageState: authFile('admin') })
  const page = await ctx.newPage()
  await page.goto('/admin/settings')
  await page.getByLabel('This site is for').selectOption(type)
  await page.getByRole('button', { name: 'Save Settings' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(type === 'school' ? 'School Settings' : 'Club Settings')
  await ctx.close()
}

test.afterAll(async ({ browser }) => {
  // Through the UI, which also drops the cached branding, so no later spec sees school words.
  await saveType(browser, 'club')
})

test('a school sees its own words everywhere, and a club gets its own back', async ({ browser }) => {
  await saveType(browser, 'school')
  // The club's own name is never rewritten: take it out before looking for the word.
  const { data } = await serviceDb().from('club_settings').select('name').single()
  const anon = await browser.newContext({ storageState: ANON_STATE })
  const visitor = await anon.newPage()
  const text = async (path: string) => {
    await visitor.goto(path)
    await expect(visitor.locator('h1, h2, .auth-title, .page-hero').first()).toBeVisible()
    return (await visitor.locator('body').innerText()).replaceAll(data!.name, '').replaceAll(data!.name.toUpperCase(), '')
      .replace(/\S+\.com\/\S+|Club Playing Shirt|Club events/gi, '') // seeded social links and products: typed by the client
  }
  for (const path of ['/', '/register', '/login', '/club', '/club/teams', '/stats?view=records', '/news?view=photos', '/club/contact', '/club/shop', '/news', '/club/privacy']) {
    expect(await text(path), path).not.toMatch(/\bclub\b/i)
  }
  await visitor.goto('/register')
  await expect(visitor.locator('.auth-title')).toHaveText('Sign Up')
  expect(await text('/stats?view=records')).toMatch(/school records/i)
  expect(await text('/players')).not.toMatch(/learner/i)
  await anon.close()

  const adminCtx = await browser.newContext({ storageState: authFile('admin') })
  const admin = await adminCtx.newPage()
  await admin.goto('/admin/players')
  await expect(admin.getByRole('button', { name: '+ Add Learner' })).toBeVisible()
  await expect(admin.getByRole('link', { name: 'Learners', exact: true }).first()).toBeVisible()
  await admin.goto('/admin/setup')
  await expect(admin.getByRole('heading', { level: 1 })).toHaveText('School Setup')
  await adminCtx.close()

  await saveType(browser, 'club')
  const back = await browser.newContext({ storageState: ANON_STATE })
  const page = await back.newPage()
  await page.goto('/register')
  await expect(page.locator('.auth-title')).toHaveText('Join the Club')
  await back.close()
})
