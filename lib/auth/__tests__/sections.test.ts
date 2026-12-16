import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ADMIN_SECTIONS, sectionForPath, sectionsFor, canAccessPath, mfaRedirectNeeded, navSectionsFor,
} from '../sections'

const keys = (caps: Parameters<typeof sectionsFor>[0]) => sectionsFor(caps).map((s) => s.key).sort()

describe('admin sections', () => {
  it('admin_sees_all', () => {
    expect(keys(['admin'])).toEqual(ADMIN_SECTIONS.map((s) => s.key).sort())
    expect(keys(['admin'])).toEqual(expect.arrayContaining([
      'users', 'settings', 'setup', 'seasons', 'grounds', 'opponents', 'news', 'audit', 'enquiries', 'safeguarding',
      'teams', 'squads', 'competitions', 'players', 'availability', 'gallery', 'selection', 'matches', 'scoring', 'orders', 'products', 'memberships',
    ]))
  })

  it('coach_sections', () => {
    expect(keys(['coach'])).toEqual(['availability', 'gallery', 'matches', 'players', 'selection', 'squads'])
  })

  it('scorer_only_scoring', () => {
    expect(keys(['scorer'])).toEqual(['scoring'])
  })

  it('shop_only_orders_products', () => {
    expect(keys(['shop'])).toEqual(['memberships', 'orders', 'products'])
  })

  it('no capabilities sees nothing', () => {
    expect(sectionsFor([])).toEqual([])
  })

  it('maps paths to sections', () => {
    expect(sectionForPath('/admin/users')?.key).toBe('users')
    expect(sectionForPath('/admin/news/abc')?.key).toBe('news')
    expect(sectionForPath('/admin/matches/abc/score')?.key).toBe('scoring')
    expect(sectionForPath('/admin/matches/abc/select')?.key).toBe('selection')
    expect(sectionForPath('/admin/matches')?.key).toBe('matches')
    expect(sectionForPath('/admin')).toBeNull()
    expect(sectionForPath('/admin/userspace')).toBeNull()
  })

  it('canAccessPath follows the map', () => {
    expect(canAccessPath(['coach'], '/admin/players')).toBe(true)
    expect(canAccessPath(['coach'], '/admin/users')).toBe(false)
    expect(canAccessPath(['coach'], '/admin/gallery/abc')).toBe(true)
    expect(canAccessPath(['scorer'], '/admin/gallery')).toBe(false)
    expect(canAccessPath(['shop'], '/admin/gallery')).toBe(false)
    expect(canAccessPath(['scorer'], '/admin/matches/1/score')).toBe(true)
    expect(canAccessPath(['scorer'], '/admin/matches/1/select')).toBe(false)
    expect(canAccessPath(['admin'], '/admin/audit')).toBe(true)
    expect(canAccessPath(['shop'], '/admin/mfa')).toBe(true)
  })

  it('nav drops the sections of a module that is off; Orders stays while there are orders', () => {
    const nav = (...a: Parameters<typeof navSectionsFor>) => navSectionsFor(...a).map((x) => x.key)
    expect(nav(['shop'], [])).toEqual([])
    expect(nav(['shop'], [], { hasOrders: true })).toEqual(['orders'])
    expect(nav(['shop'], ['shop'])).toEqual(['orders', 'products'])
    expect(nav(['shop'], ['memberships'])).toEqual(['orders', 'products', 'memberships'])
    expect(nav(['shop'], ['shop', 'memberships'])).toEqual(['orders', 'products', 'memberships'])
    expect(nav(['admin'], ['shop'])).not.toContain('safeguarding')
    expect(nav(['admin'], null)).toContain('safeguarding')
    expect(nav(['coach'], [])).toEqual(['players'])
    expect(nav(['coach'], ['matches'])).toEqual(['players', 'matches'])
    expect(nav(['scorer'], ['matches'])).toEqual([])
    expect(nav(['scorer'], ['matches', 'scoring'])).toEqual(['scoring'])
    expect(nav(['admin'], ['shop'])).toEqual(['users', 'settings', 'setup', 'audit', 'enquiries', 'players', 'orders', 'products'])
    expect(nav(['coach'], ['matches', 'team_management', 'media'])).toEqual(['players', 'squads', 'availability', 'gallery', 'matches'])
    expect(nav(['admin'], ['juniors'])).not.toContain('news')
  })

  it('mfaRedirectNeeded only for raw admin/shop roles at aal1 with the setting on', () => {
    const on = { requireMfa: true, aal: 'aal1' }
    expect(mfaRedirectNeeded({ roles: ['admin'], path: '/admin/users', ...on })).toBe(true)
    expect(mfaRedirectNeeded({ roles: ['admin'], path: '/admin', ...on })).toBe(true)
    expect(mfaRedirectNeeded({ roles: ['shop'], path: '/admin/orders', ...on })).toBe(true)
    expect(mfaRedirectNeeded({ roles: ['shop', 'coach'], path: '/admin/players', ...on })).toBe(false)
    expect(mfaRedirectNeeded({ roles: ['coach'], path: '/admin/players', ...on })).toBe(false)
    // hub: shop-only is sent to MFA; shop + coach/scorer can use the hub at aal1; admin always enrols
    expect(mfaRedirectNeeded({ roles: ['shop'], path: '/admin', ...on })).toBe(true)
    expect(mfaRedirectNeeded({ roles: ['shop', 'coach'], path: '/admin', ...on })).toBe(false)
    expect(mfaRedirectNeeded({ roles: ['shop', 'scorer'], path: '/admin', ...on })).toBe(false)
    expect(mfaRedirectNeeded({ roles: ['shop', 'coach'], path: '/admin/orders', ...on })).toBe(true)
    expect(mfaRedirectNeeded({ roles: ['admin', 'coach'], path: '/admin', ...on })).toBe(true)
    expect(mfaRedirectNeeded({ roles: ['shop'], path: '/admin', requireMfa: false, aal: 'aal1' })).toBe(false)
    expect(mfaRedirectNeeded({ roles: ['admin'], path: '/admin/mfa', ...on })).toBe(false)
    expect(mfaRedirectNeeded({ roles: ['admin'], path: '/admin/users', requireMfa: false, aal: 'aal1' })).toBe(false)
    expect(mfaRedirectNeeded({ roles: ['admin'], path: '/admin/users', requireMfa: true, aal: 'aal2' })).toBe(false)
  })

  it('scorer reaches only the matches list and score; new/select need coach', () => {
    expect(canAccessPath(['scorer'], '/admin/matches')).toBe(true)
    expect(canAccessPath(['scorer'], '/admin/matches/1/score')).toBe(true)
    expect(canAccessPath(['scorer'], '/admin/matches/new')).toBe(false)
    expect(canAccessPath(['scorer'], '/admin/matches/1/select')).toBe(false)
    expect(canAccessPath(['coach'], '/admin/matches/new')).toBe(true)
    expect(canAccessPath(['coach'], '/admin/matches/1/select')).toBe(true)
    expect(canAccessPath(['admin'], '/admin/matches/1/score')).toBe(true)
  })

  it('nested layouts guard the same section the path map names', () => {
    const root = join(__dirname, '../../../app/admin')
    const cases: [string, string][] = [
      ['matches/new', 'matches'],
      ['matches/[id]/select', 'selection'],
      ['matches/[id]/score', 'scoring'],
    ]
    for (const [dir, key] of cases) {
      const file = join(root, dir, 'layout.tsx')
      expect(existsSync(file)).toBe(true)
      expect(readFileSync(file, 'utf8')).toContain(`guardSection('${key}')`)
      expect(sectionForPath('/admin/' + dir.replace('[id]', 'abc'))?.key).toBe(key)
    }
  })
})
