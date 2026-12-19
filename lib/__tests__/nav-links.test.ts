import { describe, expect, it } from 'vitest'
import { footerLinks, publicLinks } from '../nav-links'
import { wordsFor } from '../wording'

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

  it('News follows media', () => {
    expect(hrefs(publicLinks(['shop']))).not.toContain('/news')
    expect(hrefs(publicLinks(['media']))).toContain('/news')
  })

  it('footer: the menu plus Privacy', () => {
    expect(footerLinks(['matches', 'scoring', 'media']).map(l => l.label)).toEqual(['Matches', 'Players', 'Stats', 'News', 'Club', 'Privacy'])
    expect(hrefs(footerLinks([]))).toEqual(['/club', '/club/privacy'])
  })
})
