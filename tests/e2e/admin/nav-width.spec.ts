import { expect, test } from '@playwright/test'

/** The top bar never runs off the side: signed in with every section on is its widest. */
for (const width of [1024, 1280, 1400, 1401, 1440, 1920]) {
  test(`signed in, the top bar fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/fixtures')
    await expect(page.getByRole('link', { name: 'Notifications' })).toBeVisible()
    const inner = page.locator('.nav-inner')
    const { right, inside } = await inner.evaluate((el) => ({
      right: Math.max(...[...el.querySelectorAll('a, button')].map((x) => x.getBoundingClientRect().right)),
      inside: el.getBoundingClientRect().right,
    }))
    expect(right).toBeLessThanOrEqual(inside)
  })
}
