import { test, expect } from '@playwright/test'

/** email_delivery_panel: admins see whether email is on (the local stack sends to Mailpit) on /admin/settings. */
test('admin sees email delivery status in settings', async ({ page }) => {
  await page.goto('/admin/settings')
  const panel = page.getByTestId('email-delivery')
  await expect(panel).toContainText('Email delivery')
  await expect(panel).toContainText('Sending as')
  await expect(panel).toContainText('noreply@local.test')
})
