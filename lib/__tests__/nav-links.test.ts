import { describe, expect, it } from 'vitest'
import { footerLinks, publicLinks } from '../nav-links'
import { getAdminLinks, getScorerLinks, getShopLinks } from '@/app/dashboard/_lib/links'

const hrefs = (l: { href: string }[]) => l.map(x => x.href)

describe('menus follow the modules', () => {
  it('public menu: Shop only when the shop is on', () => {
    expect(hrefs(publicLinks([]))).not.toContain('/shop')
    expect(hrefs(publicLinks(['shop']))).toContain('/shop')
    expect(publicLinks(null).map(l => l.label)).toEqual(['Fixtures', 'Results', 'Teams', 'Squad', 'Stats', 'Records', 'Analytics', 'News', 'Shop', 'Contact'])
  })

  it('public menu: with memberships but no shop the same page is called Membership', () => {
    expect(publicLinks(['memberships'])).toContainEqual({ href: '/shop', label: 'Membership' })
    expect(publicLinks(['memberships']).map(l => l.label)).not.toContain('Shop')
    expect(publicLinks(['shop', 'memberships'])).toContainEqual({ href: '/shop', label: 'Shop' })
  })

  it('public menu: a store has no cricket pages; without scoring the statistics go', () => {
    expect(hrefs(publicLinks(['shop', 'memberships']))).toEqual(['/shop', '/contact'])
    expect(hrefs(publicLinks(['matches']))).toEqual(['/fixtures', '/results', '/teams', '/squad', '/contact'])
    expect(hrefs(publicLinks(['matches', 'scoring']))).toEqual(expect.arrayContaining(['/stats', '/records']))
  })

  it('public menu: Analytics only when the club has it', () => {
    expect(hrefs(publicLinks([]))).not.toContain('/analytics')
    expect(hrefs(publicLinks(['analytics']))).toContain('/analytics')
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

  it('home page footer: Gallery follows media', () => {
    expect(footerLinks(['matches', 'scoring', 'media']).map(l => l.label)).toEqual(['Fixtures', 'Results', 'Stats', 'Gallery', 'Contact', 'Privacy'])
    expect(hrefs(footerLinks([]))).toEqual(['/contact', '/privacy'])
  })

  it('dashboard admin tiles: Analytics and Safeguarding follow their modules', () => {
    expect(hrefs(getAdminLinks([]))).not.toContain('/analytics')
    expect(hrefs(getAdminLinks([]))).not.toContain('/admin/safeguarding')
    expect(hrefs(getAdminLinks([]))).not.toContain('/admin/matches')
    expect(hrefs(getAdminLinks(['matches']))).toEqual(expect.arrayContaining(['/admin/matches', '/admin/seasons', '/admin/teams']))
    expect(hrefs(getAdminLinks(['analytics', 'juniors']))).toEqual(expect.arrayContaining(['/analytics', '/admin/safeguarding']))
  })

  it('dashboard shop tiles: with the shop off only Orders stays, and only if there are orders', () => {
    expect(hrefs(getShopLinks(['shop']))).toEqual(['/admin/orders', '/admin/products'])
    expect(hrefs(getShopLinks(['memberships']))).toEqual(['/admin/orders', '/admin/products'])
    expect(getShopLinks([])).toEqual([])
    expect(hrefs(getShopLinks([], { hasOrders: true }))).toEqual(['/admin/orders'])
  })
})
