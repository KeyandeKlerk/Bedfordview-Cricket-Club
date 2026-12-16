import { describe, expect, it } from 'vitest'
import { publicLinks } from '../nav-links'
import { getAdminLinks, getShopLinks } from '@/app/dashboard/_lib/links'

const hrefs = (l: { href: string }[]) => l.map(x => x.href)

describe('menus follow the modules', () => {
  it('public menu: Shop only when the shop is on', () => {
    expect(hrefs(publicLinks([]))).not.toContain('/shop')
    expect(hrefs(publicLinks(['shop']))).toContain('/shop')
    expect(publicLinks(null).map(l => l.label)).toEqual(['Fixtures', 'Results', 'Squad', 'Stats', 'Records', 'News', 'Shop', 'Contact'])
  })

  it('dashboard admin tiles: Analytics and Safeguarding follow their modules', () => {
    expect(hrefs(getAdminLinks([]))).not.toContain('/analytics')
    expect(hrefs(getAdminLinks([]))).not.toContain('/admin/safeguarding')
    expect(hrefs(getAdminLinks([]))).toContain('/admin/matches')
    expect(hrefs(getAdminLinks(['analytics', 'juniors']))).toEqual(expect.arrayContaining(['/analytics', '/admin/safeguarding']))
  })

  it('dashboard shop tiles: with the shop off only Orders stays, and only while orders are open', () => {
    expect(hrefs(getShopLinks(['shop']))).toEqual(['/admin/orders', '/admin/products'])
    expect(getShopLinks([])).toEqual([])
    expect(hrefs(getShopLinks([], { openOrders: true }))).toEqual(['/admin/orders'])
  })
})
