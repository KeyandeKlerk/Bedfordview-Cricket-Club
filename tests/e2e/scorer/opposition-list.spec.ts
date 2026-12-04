import { test, expect } from '@playwright/test'
import { serviceDb, signInAs, tag } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { openScorer, setUpTwoASide } from '../helpers/scorer-ui'
import { createOpponent } from '@/lib/db/club'

/**
 * opposition_list: the first match against a club types its players; the next match against that club offers them as
 * ticks, and both matches' rows point at the same list entries. Offline (production builds), the cached scorer page
 * still offers the list.
 */
async function freshOpponent(): Promise<string> {
  const name = `List CC ${tag()}`
  await createOpponent(await signInAs('admin'), { canonical_name: name })
  return name
}

const linkedIds = async (matchId: string) => {
  const { data } = await serviceDb().from('match_players').select('opposition_player_id, display_name')
    .eq('match_id', matchId).not('opposition_player_id', 'is', null).order('display_name')
  return data!
}

test('second match against a club picks its players from the list', async ({ page }) => {
  const opponent = await freshOpponent()
  const first = await createMatch({ xiSize: 2, opponent })
  await openScorer(page, first.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Ann Lee', 'Bob Ray'], 'Bob Ray')

  const second = await createMatch({ xiSize: 2, opponent, inDays: 7 })
  await openScorer(page, second.id)
  await page.getByRole('button', { name: /Confirm Squad/ }).waitFor()
  for (const name of ['Pat Player', 'Alex Adams']) {
    await page.getByPlaceholder('Search players...').fill(name.split(' ')[0])
    await page.locator('label', { hasText: name }).locator('input[type="checkbox"]').check()
  }
  await page.getByRole('button', { name: 'Confirm Squad (2/2) →' }).click()
  await expect(page.getByRole('checkbox', { name: 'Ann Lee', exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Bob Ray', exact: true })).toBeVisible()
  await page.goto('about:blank')

  await openScorer(page, second.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Ann Lee', 'Bob Ray'], 'Bob Ray')
  const a = await linkedIds(first.id)
  const b = await linkedIds(second.id)
  expect(b.map((r) => r.display_name)).toEqual(['Ann Lee', 'Bob Ray'])
  expect(b.map((r) => r.opposition_player_id)).toEqual(a.map((r) => r.opposition_player_id))
})

test('offline, the cached scorer page still offers the list', async ({ page, context }) => {
  test.skip(!process.env.CI && !process.env.E2E_PROD, 'the service worker registers in production builds only')
  const opponent = await freshOpponent()
  const first = await createMatch({ xiSize: 2, opponent })
  await openScorer(page, first.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Ann Lee', 'Bob Ray'], 'Bob Ray')

  const second = await createMatch({ xiSize: 2, opponent, inDays: 7 })
  await openScorer(page, second.id)
  await expect.poll(() => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg?.active) return false
    return !!(await caches.match(location.origin + location.pathname))
  }), { timeout: 30_000 }).toBe(true)
  await context.setOffline(true)
  await page.reload()
  for (const name of ['Pat Player', 'Alex Adams']) {
    await page.getByPlaceholder('Search players...').fill(name.split(' ')[0])
    await page.locator('label', { hasText: name }).locator('input[type="checkbox"]').check()
  }
  await page.getByRole('button', { name: 'Confirm Squad (2/2) →' }).click()
  await expect(page.getByRole('checkbox', { name: 'Ann Lee', exact: true })).toBeVisible()
  await context.setOffline(false)
})
