import { test, expect } from '@playwright/test'

/**
 * email_preference_persists: a member flips notification emails on /notifications (set_email_notifications), the
 * choice survives a reload, and flipping it back restores where it started (on, unless an earlier run failed).
 */
test('member turns notification emails off and back on', async ({ page }) => {
  const box = () => page.getByTestId('email-notifications').getByRole('checkbox')
  await page.goto('/notifications')
  await expect(box()).toBeVisible()
  const initial = await box().isChecked()

  await box().setChecked(!initial)
  await expect(box()).toBeEnabled()
  await page.reload()
  await expect(box()).toBeChecked({ checked: !initial })

  await box().setChecked(initial)
  await expect(box()).toBeEnabled()
  await page.reload()
  await expect(box()).toBeChecked({ checked: initial })
})
