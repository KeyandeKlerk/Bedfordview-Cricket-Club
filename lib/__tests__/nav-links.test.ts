import { describe, expect, it } from 'vitest'
import { footerLinks, publicLinks } from '../nav-links'
import { wordsFor } from '../wording'
import { getAdminLinks, getScorerLinks, getShopLinks } from '@/app/dashboard/_lib/links'

const hrefs = (l: { href: string }[]) => l.map(x => x.href)

describe('menus follow the modules', () => {
  it('public menu: five items, each following its module; Club always', () => {
    expect(publicLinks(null).map(l => l.label)).toEqual(['Matches', 'Players', 'Stats', 'News', 'Club'])
    expect(hrefs(publicLinks(['shop', 'memberships']))).toEqual(['/club'])
    expect(hrefs(publicLinks(['matches']))).toEqual(['/matches', '/players', '/club'])
    expect(hrefs(publicLinks(['matches', 'scoring']))).toContain('/stats')
    expect(hrefs(publicLinks(null))).not.toContain('/records')
  })

  it('a school\'s menu says School', () => {
    expect(publicLinks(null, wordsFor('school')).map(l => l.label)).toEqual(['Matches', 'Players', 'Stats', 'News', 'School'])
  })

  it('News follows media; availability follows team management', () => {
    expect(hrefs(publicLinks(['shop']))).not.toContain('/news')
    expect(hrefs(publicLinks(['media']))).toContain('/news')
    expect(hrefs(getAdminLinks([]))).not.toContain('/admin/news')
    expect(hrefs(getAdminLinks([]))).not.toContain('/admin/availability')
    expect(hrefs(getAdminLinks(['media', 'team_management']))).toEqual(expect.arrayContaining(['/admin/news', '/admin/availability']))
    expect(getScorerLinks([])).toEqual([])
    expect(hrefs(getScorerLinks(['matches']))).toEqual(['/admin/matches'])
    expect(hrefs(getScorerLinks(['matches', 'team_management']))).toEqual(['/admin/matches', '/admin/availability'])
  })

  it('footer: the menu plus Privacy', () => {
    expect(footerLinks(['matches', 'scoring', 'media']).map(l => l.label)).toEqual(['Matches', 'Players', 'Stats', 'News', 'Club', 'Privacy'])
    expect(hrefs(footerLinks([]))).toEqual(['/club', '/club/privacy'])
  })

  it('dashboard admin tiles: Analytics and Safeguarding follow their modules', () => {
    expect(hrefs(getAdminLinks([]))).not.toContain('/stats?view=analysis')
    expect(hrefs(getAdminLinks([]))).not.toContain('/admin/safeguarding')
    expect(hrefs(getAdminLinks([]))).not.toContain('/admin/matches')
    expect(hrefs(getAdminLinks(['matches']))).toEqual(expect.arrayContaining(['/admin/matches', '/admin/seasons', '/admin/teams']))
    expect(hrefs(getAdminLinks(['analytics', 'juniors']))).toEqual(expect.arrayContaining(['/stats?view=analysis', '/admin/safeguarding']))
  })

  it('dashboard shop tiles: with the shop off only Orders stays, and only if there are orders', () => {
    expect(hrefs(getShopLinks(['shop']))).toEqual(['/admin/orders', '/admin/products'])
    expect(hrefs(getShopLinks(['memberships']))).toEqual(['/admin/orders', '/admin/products'])
    expect(getShopLinks([])).toEqual([])
    expect(hrefs(getShopLinks([], { hasOrders: true }))).toEqual(['/admin/orders'])
  })
})
