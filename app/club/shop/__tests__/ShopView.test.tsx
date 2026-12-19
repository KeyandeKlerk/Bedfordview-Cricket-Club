import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: [] as string[] | null, loading: false, tiers: [{ id: 'm' }] as unknown[], error: null as string | null }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useModules: () => m.modules }))
vi.mock('../_lib/useShop', () => ({ useShop: () => ({ club: { name: 'Riverside CC', shortName: 'RCC' }, loadError: m.error, loading: m.loading, membershipProducts: m.tiers, checkoutOpen: false }) }))
vi.mock('../_components/MembershipSection', () => ({ MembershipSection: () => <p>Membership offers</p> }))
vi.mock('../_components/KitSection', () => ({ KitSection: () => <p>Kit for sale</p> }))

import ShopView from '../ShopView'

const show = (modules: string[] | null, section: 'membership' | 'shop') => { m.modules = modules; return render(<ShopView section={section} />) }

it('membership is its own page: memberships, no kit, even with the shop on', () => {
  show(['shop', 'memberships'], 'membership')
  expect(screen.getByRole('heading', { name: 'Membership' })).toBeInTheDocument()
  expect(screen.getByText('Membership offers')).toBeInTheDocument()
  expect(screen.queryByText('Kit for sale')).toBeNull()
})

it('the shop sells kit only, even with memberships on', () => {
  show(['shop', 'memberships'], 'shop')
  expect(screen.getByRole('heading', { level: 1, name: 'Shop' })).toBeInTheDocument()
  expect(screen.getByText('Kit for sale')).toBeInTheDocument()
  expect(screen.queryByText('Membership offers')).toBeNull()
})

it('memberships with none on sale yet: says so instead of an empty page', () => {
  m.tiers = []
  const { unmount } = show(['memberships'], 'membership')
  expect(screen.getByText(/No memberships are on sale right now/)).toBeInTheDocument()
  unmount()
  const kit = show(['shop', 'memberships'], 'shop')
  expect(screen.queryByText(/No memberships are on sale/)).toBeNull()
  kit.unmount()
  m.loading = true
  const loading = show(['memberships'], 'membership')
  expect(screen.queryByText(/No memberships are on sale/)).toBeNull()
  loading.unmount()
  m.loading = false; m.error = 'Could not load.'
  show(['memberships'], 'membership')
  expect(screen.queryByText(/No memberships are on sale/)).toBeNull()
})
