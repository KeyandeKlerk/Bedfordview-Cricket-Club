import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: [] as string[] | null }))
vi.mock('@/components/layout/SessionProvider', () => ({ useModules: () => m.modules }))
vi.mock('../_lib/useShop', () => ({ useShop: () => ({ club: { name: 'Riverside CC', shortName: 'RCC' }, loadError: null, checkoutOpen: false }) }))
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
