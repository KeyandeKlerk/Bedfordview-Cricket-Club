import { test, expect } from '@playwright/test'

/** P3-6: the checklist reflects real setup state of the seeded club (staff granted, fixtures, players, season). */
test('admin setup checklist marks seeded state done and links from the hub', async ({ page }) => {
  await page.goto('/admin/setup')
  const done = page.locator('.setup-step.done')
  for (const label of ['Invite coaches and scorers', 'Create a season', 'Add your teams', 'Add your competitions', 'Add opponents', 'Add players', 'Create your first fixture', 'Open an availability window']) {
    await expect(done.filter({ hasText: label })).toHaveCount(1)
  }
  const pending = await page.locator('.setup-step:not(.done)').count()
  await page.goto('/admin')
  if (pending > 0) await expect(page.getByTestId('setup-banner')).toBeVisible()
  else await expect(page.getByTestId('setup-banner')).toHaveCount(0)
})
