import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: [] as string[] | null, loading: false, tiers: [{ id: 'm' }] as unknown[], error: null as string | null }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useModules: () => m.modules }))
vi.mock('../_lib/useShop', () => ({ useShop: () => ({ club: { name: 'Riverside CC', shortName: 'RCC' }, loadError: m.error, loading: m.loading, membershipProducts: m.tiers, checkoutOpen: false }) }))
vi.mock('../_components/MembershipSection', () => ({ MembershipSection: () => <p>Membership offers</p> }))
vi.mock('../_components/KitSection', () => ({ KitSection: () => <p>Kit for sale</p> }))

import ShopView from '../ShopView'

const show = (modules: string[] | null) => { m.modules = modules; return render(<ShopView />) }

it('sells both with both modules on', () => {
  show(['shop', 'memberships'])
  expect(screen.getByText('Club Shop')).toBeInTheDocument()
  expect(screen.getByText('Membership offers')).toBeInTheDocument()
  expect(screen.getByText('Kit for sale')).toBeInTheDocument()
})

it('memberships without a shop: no empty kit section, and the page is called Membership', () => {
  show(['memberships'])
  expect(screen.getByRole('heading', { name: 'Membership' })).toBeInTheDocument()
  expect(screen.queryByText('Club Shop')).toBeNull()
  expect(screen.queryByText('Kit for sale')).toBeNull()
  expect(screen.getByText('Membership offers')).toBeInTheDocument()
})

it('a shop without memberships offers none', () => {
  show(['shop'])
  expect(screen.getByText('Kit for sale')).toBeInTheDocument()
  expect(screen.queryByText('Membership offers')).toBeNull()
  expect(screen.queryByText(/Membership, playing kit/)).toBeNull()
})

it('memberships only, with none on sale yet: says so instead of an empty page', () => {
  m.tiers = []
  const { unmount } = show(['memberships'])
  expect(screen.getByText(/No memberships are on sale right now/)).toBeInTheDocument()
  unmount()
  const both = show(['shop', 'memberships'])
  expect(screen.queryByText(/No memberships are on sale/)).toBeNull()
  both.unmount()
  m.loading = true
  const loading = show(['memberships'])
  expect(screen.queryByText(/No memberships are on sale/)).toBeNull()
  loading.unmount()
  m.loading = false; m.error = 'Could not load.'
  show(['memberships'])
  expect(screen.queryByText(/No memberships are on sale/)).toBeNull()
})
