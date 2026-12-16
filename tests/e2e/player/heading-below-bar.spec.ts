import { test, expect } from '@playwright/test'
import { listWindows } from '@/lib/db/availability'
import { signInAs } from '../helpers/db'

/** The page heading starts below the fixed top bar, on a phone and on a desktop. */
test('availability and notifications headings are not under the top bar', async ({ page }) => {
  const [window] = await listWindows(await signInAs('player'))
  for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size)
    for (const [path, eyebrow] of [[`/availability/${window.id}`, '.avail-eyebrow'], ['/notifications', '.notif-eyebrow']] as const) {
      await page.goto(path)
      await expect(page.locator(eyebrow)).toBeVisible()
      const bar = (await page.locator('nav.nav').boundingBox())!
      const heading = (await page.locator(eyebrow).boundingBox())!
      expect(heading.y, `${path} at ${size.width}px`).toBeGreaterThanOrEqual(bar.y + bar.height)
    }
  }
})
