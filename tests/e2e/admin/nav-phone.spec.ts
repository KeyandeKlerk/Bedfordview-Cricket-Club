import { test, expect, type Locator } from '@playwright/test'

/** On a phone the notification bell sits in the nav row beside the menu button, never on top of it. */
const PHONES = [{ width: 320, height: 568 }, { width: 393, height: 852 }, { width: 440, height: 956 }]

async function box(l: Locator) {
  const b = await l.boundingBox()
  if (!b) throw new Error('not visible')
  return b
}

for (const vp of PHONES) {
  test(`bell and menu do not overlap at ${vp.width}x${vp.height}`, async ({ page }) => {
    await page.setViewportSize(vp)
    for (const path of ['/dashboard', '/admin']) {
      await page.goto(path)
      const bell = page.getByTitle('Notifications')
      const menu = page.getByRole('button', { name: 'Menu' })
      await expect(bell).toHaveCount(1)
      await expect(bell).toBeVisible()
      await expect(menu).toBeVisible()
      const a = await box(bell), m = await box(menu)
      const overlap = a.x < m.x + m.width && m.x < a.x + a.width && a.y < m.y + m.height && m.y < a.y + a.height
      expect(overlap, `${path}: bell ${JSON.stringify(a)} menu ${JSON.stringify(m)}`).toBe(false)
      expect(a.x + a.width).toBeLessThanOrEqual(vp.width)
      await menu.click()
      await expect(menu).toHaveAttribute('aria-expanded', 'true')
      await menu.click()
    }
  })
}
