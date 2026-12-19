import { test, expect } from '@playwright/test'

/** Redesign B4: on a phone every admin list fits the screen; no row action is out of view. */
const PAGES = ['grounds', 'opponents', 'seasons', 'teams', 'users', 'competitions', 'memberships', 'safeguarding', 'audit']

for (const width of [320, 390]) {
  test(`admin lists fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of PAGES) {
      await page.goto(`/admin/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      const offscreen = await page.evaluate(() => Array.from(document.querySelectorAll('.table-stack button, .table-stack a, .table-stack select'))
        .filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && (b.right > window.innerWidth + 0.5 || b.left < -0.5) })
        .map((el) => el.textContent?.trim()))
      expect(offscreen, path).toEqual([])
      const wide = await page.evaluate(() => Array.from(document.querySelectorAll('.table-stack')).map((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth))
      expect(wide.every((d) => d <= 1), `${path} scrolls sideways: ${wide}`).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width)
    }
  })
}
