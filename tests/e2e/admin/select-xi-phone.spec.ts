import { test, expect } from '@playwright/test'
import { serviceDb } from '../helpers/db'

/** Redesign B3: on a phone a selection row's badge never sits on the player's name, and the page never scrolls sideways. */
for (const width of [320, 390]) {
  test(`Select XI rows fit at ${width}px`, async ({ page }) => {
    const { data } = await serviceDb().from('matches').select('id').eq('status', 'upcoming').limit(1).single()
    await page.setViewportSize({ width, height: 800 })
    await page.goto(`/admin/matches/${data!.id}/select`)
    const rows = page.locator('.sx-player-row')
    await expect(rows.first()).toBeVisible()
    const clashes = await rows.evaluateAll((els) => els.flatMap((row) => {
      const name = row.querySelector('.sx-player-name')!.getBoundingClientRect()
      return Array.from(row.querySelectorAll('.sx-avail-pill')).flatMap((pill) => {
        const b = pill.getBoundingClientRect()
        const overlap = b.left < name.right && name.left < b.right && b.top < name.bottom && name.top < b.bottom
        return overlap || b.right > window.innerWidth ? [row.textContent] : []
      })
    }))
    expect(clashes).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}
