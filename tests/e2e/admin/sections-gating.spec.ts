import { test, expect } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { authFile, type Persona } from '../helpers/personas'

/**
 * admin_sections_gated_per_capability: each persona's admin nav lists exactly its sections, permitted section pages
 * render (200) and every other section is a 404 from the server-side guard. Members without a capability are sent
 * from /admin to /dashboard. Capabilities: admin → everything; coach → players, squads, availability,
 * fixtures (matches/new) and selection; scorer → match list + scoring; shop → orders, products, memberships.
 */
test.describe.configure({ mode: 'serial' })

let matchId = ''
test.beforeAll(async () => {
  matchId = (await createMatch({ xiSize: 2, inDays: 12 })).id
})

const ADMIN_ONLY = ['users', 'settings', 'setup', 'seasons', 'teams', 'competitions', 'grounds', 'opponents', 'news', 'audit', 'enquiries', 'safeguarding'].map((s) => `/admin/${s}`)
const COACH = ['/admin/players', '/admin/squads', '/admin/availability', '/admin/gallery', '/admin/matches/new', () => `/admin/matches/${matchId}/select`]
const MATCH_LIST = ['/admin/matches']
const SCORING = [() => `/admin/matches/${matchId}/score`]
const SHOP = ['/admin/orders', '/admin/products', '/admin/memberships']

type P = string | (() => string)
const all: P[] = [...ADMIN_ONLY, ...COACH, ...MATCH_LIST, ...SCORING, ...SHOP]

const cases: { persona: Persona; allowed: P[]; nav: string[] }[] = [
  {
    persona: 'admin', allowed: all,
    nav: ['Today', 'Fixtures and results', 'Availability', 'Players', 'Teams', 'Squads', 'Safeguarding', 'Accounts and roles',
      'News', 'Gallery', 'Orders', 'Shop products', 'Memberships', 'Enquiries',
      'Seasons', 'Competitions', 'Grounds', 'Opponents', 'Club settings', 'Setup checklist', 'Audit log'],
  },
  { persona: 'coach', allowed: [...COACH, ...MATCH_LIST], nav: ['Today', 'Fixtures and results', 'Availability', 'Players', 'Squads', 'Gallery'] },
  { persona: 'scorer', allowed: [...MATCH_LIST, ...SCORING], nav: ['Today', 'Scoring'] },
  { persona: 'shop', allowed: SHOP, nav: ['Today', 'Orders', 'Shop products', 'Memberships'] },
]

const resolve = (p: P) => (typeof p === 'function' ? p() : p)

for (const c of cases) {
  test(`${c.persona}: nav and section access match its capabilities`, async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: authFile(c.persona) })
    const page = await ctx.newPage()

    await page.goto('/admin')
    const nav = page.getByRole('navigation', { name: 'Admin sections' })
    await expect(nav.getByRole('link')).toHaveText(c.nav)

    const allowed = new Set(c.allowed.map(resolve))
    for (const path of all.map(resolve)) {
      const res = await page.goto(path)
      const expected = allowed.has(path) ? 200 : 404
      expect(res?.status(), `${c.persona} ${path}`).toBe(expected)
    }
    await ctx.close()
  })
}

for (const persona of ['player', 'guardian'] as const) {
  test(`${persona}: no admin access`, async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: authFile(persona) })
    const page = await ctx.newPage()
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/dashboard$/)
    for (const path of all.map(resolve)) {
      const res = await page.goto(path)
      expect(page.url().endsWith('/dashboard') || res?.status() === 404, `${persona} ${path} → ${page.url()} ${res?.status()}`).toBe(true)
    }
    await ctx.close()
  })
}
