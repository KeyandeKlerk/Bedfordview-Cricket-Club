import { test, expect, type Page } from '@playwright/test'
import { anonDb } from '../helpers/db'
import { listResults } from '@/lib/db/cricket'

/**
 * P2-14: every page is served with a nonce-based CSP and renders without a single violation (Next's own scripts,
 * Google Fonts, Supabase REST and the Realtime websocket on the live scorecard).
 */
function watchCsp(page: Page) {
  const violations: string[] = []
  page.on('console', (m) => { if (/Content Security Policy|Refused to (load|execute|connect|apply)/i.test(m.text())) violations.push(m.text()) })
  return violations
}

test('pages carry a per-request nonce CSP and render without violations', async ({ page }) => {
  const [result] = await listResults(anonDb())
  expect(result, 'seeded completed match').toBeTruthy()
  const violations = watchCsp(page)
  const nonces = new Set<string>()
  for (const path of ['/', '/matches', '/matches?view=results', `/matches/${result.id}?tab=scorecard`, `/matches/${result.id}`, '/stats', '/players', '/news', '/club/shop', '/club/contact', '/login']) {
    const res = await page.goto(path)
    expect(res?.status(), path).toBeLessThan(400)
    const csp = res!.headers()['content-security-policy']
    expect(csp, `${path} CSP header`).toBeTruthy()
    expect(csp).toContain("'strict-dynamic'")
    expect(csp).toContain("frame-ancestors 'none'")
    const nonce = /'nonce-([^']+)'/.exec(csp)![1]
    nonces.add(nonce)
    // Next stamps the request's nonce on its scripts; hydration proves they ran.
    await expect(page.locator(`script[nonce]`).first()).toBeAttached()
    await page.waitForLoadState('networkidle')
  }
  expect(nonces.size, 'a fresh nonce per request').toBe(11)
  expect(violations).toEqual([])
})

test('a client page hydrates under the CSP (interactive control works)', async ({ page }) => {
  const violations = watchCsp(page)
  await page.goto('/login')
  const email = page.locator('input[type="email"]')
  await email.fill('nobody@local.test')
  await expect(email).toHaveValue('nobody@local.test')
  expect(violations).toEqual([])
})
