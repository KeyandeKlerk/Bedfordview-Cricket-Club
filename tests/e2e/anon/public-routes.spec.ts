import { test, expect } from '@playwright/test'
import { anonDb, signInAs, tag } from '../helpers/db'
import { watchDbFailures } from '../helpers/guards'
import { listFixtures, listResults } from '@/lib/db/cricket'
import { listSquad } from '@/lib/db/people'
import { deleteArticle, upsertArticle } from '@/lib/db/content'

/**
 * public_routes_as_anon (Review Focus 1): every public route renders for an anonymous visitor with its key
 * content, and no Supabase REST/RPC call fails (a `select('*')` on a column-granted table would be 42501).
 */
test.describe.configure({ mode: 'serial' })

let completedId = ''
let upcomingId = ''
let patId = ''
let articleId = ''
const slug = `e2e-news-${tag()}`

test.beforeAll(async () => {
  const anon = anonDb()
  const [results, fixtures, squad] = await Promise.all([listResults(anon), listFixtures(anon), listSquad(anon)])
  // The scored seed match: modules-matches adds results entered by hand (our_score set) against the same opponent.
  completedId = results.find((m) => m.opponent.canonical_name === 'Riverside CC' && !m.our_score)!.id
  upcomingId = fixtures.find((m) => m.opponent.canonical_name === 'Hillcrest CC')!.id
  patId = squad.find((p) => p.display_name?.startsWith('Pat'))!.id!
  const article = await upsertArticle(await signInAs('admin'), {
    slug, title: 'E2E Season Launch', excerpt: 'Season launch evening', content_html: '<p>Join us for the season launch.</p>',
    category: 'club_news', published_at: new Date(Date.now() - 60_000).toISOString(),
  })
  articleId = article.id
})

test.afterAll(async () => {
  if (articleId) await deleteArticle(await signInAs('admin'), articleId)
})

type Route = { name: string; path: () => string; expect: (string | RegExp)[]; finalPath?: RegExp }

const routes: Route[] = [
  { name: '/', path: () => '/', expect: ['Riverside', 'Hillcrest'] },
  { name: '/matches?view=upcoming', path: () => '/matches?view=upcoming', expect: ['Matches', 'Hillcrest'] },
  { name: '/matches?view=results', path: () => '/matches?view=results', expect: ['Matches', 'Riverside'] },
  { name: '/matches?category=junior', path: () => '/matches?category=junior', expect: ['Matches'] },
  { name: '/matches/:completed?tab=scorecard', path: () => `/matches/${completedId}?tab=scorecard`, expect: ['Riverside', 'Pat', 'Fall of Wickets'] },
  { name: '/matches/:completed', path: () => `/matches/${completedId}`, expect: [/ v Riverside CC/] },
  { name: '/matches/:upcoming', path: () => `/matches/${upcomingId}`, expect: ['Upcoming', 'Preview', 'Main Oval', 'Add to calendar'] },
  { name: '/stats', path: () => '/stats', expect: ['Stats', 'Pat'] },
  { name: '/players/:pat', path: () => `/players/${patId}`, expect: ['Pat Player'] },
  { name: '/players', path: () => '/players', expect: ['Players', 'Pat Player', 'Jamie L.'] },
  { name: '/news', path: () => '/news', expect: ['E2E Season Launch'] },
  { name: '/news/:slug', path: () => `/news/${slug}`, expect: ['E2E Season Launch', 'Join us for the season launch.'] },
  { name: '/club', path: () => '/club', expect: ['Local Dev Cricket Club', 'Membership', 'Shop', 'Teams', 'Contact', 'Privacy'] },
  { name: '/club/shop', path: () => '/club/shop', expect: ['Club Playing Shirt'] },
  { name: '/club/membership', path: () => '/club/membership', expect: ['Senior Membership'] },
  { name: '/club/teams', path: () => '/club/teams', expect: ['Teams'] },
  { name: '/club/contact', path: () => '/club/contact', expect: ['Contact us', '12 Example Road'] },
  { name: '/club/privacy', path: () => '/club/privacy', expect: ['Privacy notice', 'Local Dev Cricket Club', 'Information Regulator'] },
  { name: '/news?view=photos', path: () => '/news?view=photos', expect: ['Photos'] },
  { name: '/stats?view=records', path: () => '/stats?view=records', expect: ['Club records', 'Pat'] },
  { name: '/stats?view=analysis', path: () => '/stats?view=analysis', expect: ['How the teams are doing', 'Head-to-Head'] },
  { name: '/matches/:completed?tab=analysis', path: () => `/matches/${completedId}?tab=analysis`, expect: ['Riverside CC', 'Innings'] },
  { name: '/login', path: () => '/login', expect: ['Sign in'] },
  { name: '/register', path: () => '/register', expect: ['Join the club'] },
  { name: '/forgot-password', path: () => '/forgot-password', expect: ['Reset your password'] },
]

for (const r of routes) {
  test(`anon renders ${r.name}`, async ({ page }) => {
    const watch = watchDbFailures(page)
    const res = await page.goto(r.path())
    expect(res?.status(), 'HTTP status').toBe(200)
    if (r.finalPath) await expect(page).toHaveURL(r.finalPath)
    for (const text of r.expect) await expect(page.locator('body')).toContainText(text)
    await expect(page.locator('body')).not.toContainText(/Application error|permission denied|42501/i)
    await page.waitForLoadState('networkidle')
    expect(watch.failures, 'failed Supabase REST/RPC calls').toEqual([])
    expect(watch.pageErrors, 'uncaught page errors').toEqual([])
  })
}

// Redesign §4.2: old routes are deleted, not redirected. Nothing may quietly bring one back.
test('removed routes are not found', async ({ page }) => {
  for (const path of ['/fixtures', '/results', '/live', '/junior/fixtures', '/junior/results', '/junior/stats', `/match/${completedId}/live`, `/match/${completedId}/score`, `/results/${completedId}`, `/analytics/match/${completedId}`, '/squad', '/records', '/analytics', `/stats/${patId}`, '/shop', '/membership', '/contact', '/privacy', '/gallery', '/teams']) {
    expect((await page.goto(path))!.status(), path).toBe(404)
  }
})

test('protected routes send anon to /login with a safe next', async ({ page }) => {
  for (const path of ['/dashboard', '/admin', '/notifications', '/claim-profile']) {
    await page.goto(path)
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}`))
  }
})
