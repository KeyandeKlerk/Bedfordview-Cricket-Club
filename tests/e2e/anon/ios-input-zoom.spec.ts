import { test, expect, devices } from '@playwright/test'

/** iOS Safari zooms (and stays zoomed) when a field under 16px gets focus: on touch screens every field is >= 16px. */
test.use({ ...devices['iPhone 15 Pro'], browserName: 'chromium' })

for (const path of ['/login', '/register', '/club/contact']) {
  test(`text fields on ${path} are at least 16px on a phone`, async ({ page }) => {
    await page.goto(path)
    const fields = page.locator('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea')
    await expect(fields.first()).toBeVisible()
    const sizes = await fields.evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)))
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16)
  })
}
