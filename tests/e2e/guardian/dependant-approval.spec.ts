import { test, expect } from '@playwright/test'
import { tag } from '../helpers/db'
import { authFile } from '../helpers/personas'

/**
 * guardian_adds_child_pending_then_coach_approves: the guardian adds a child on /dashboard/family (created inactive,
 * "Awaiting club approval"); the coach activates it on /dashboard/players; the guardian then sees it as managed.
 */
test('guardian adds a child → pending → coach approves → active', async ({ page, browser }) => {
  const last = `Kidd${tag()}`
  const childDob = new Date(Date.now() - 9 * 365.25 * 86_400_000).toISOString().slice(0, 10)

  await page.goto('/dashboard/family')
  await page.getByRole('button', { name: '+ Add Child' }).click()
  const form = page.locator('.fam-add-form')
  await form.locator('input').nth(0).fill('Sky')
  await form.locator('input').nth(1).fill(last)
  await form.locator('input[type="date"]').fill(childDob)
  await form.locator('select').selectOption('parent')
  await form.getByRole('checkbox').check()
  await form.getByRole('button', { name: 'Add Child' }).click()

  const card = page.locator('.fam-card', { hasText: `Sky ${last}` })
  await expect(card).toBeVisible()
  await expect(card).toContainText('Awaiting club approval')

  // Coach approves on the squad page.
  const coachCtx = await browser.newContext({ storageState: authFile('coach') })
  const coach = await coachCtx.newPage()
  await coach.goto('/dashboard/players')
  const row = coach.locator('tr', { hasText: `Sky ${last}` })
  await expect(row).toContainText('Junior')
  await row.getByRole('button', { name: 'Awaiting approval · Activate' }).click()
  await expect(row.getByRole('button', { name: 'Active' })).toBeVisible()
  await coachCtx.close()

  await page.reload()
  await expect(page.locator('.fam-card', { hasText: `Sky ${last}` })).toContainText('Managed by you')
})
