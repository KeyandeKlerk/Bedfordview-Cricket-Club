import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: ['shop'] as string[] | null }))
vi.mock('@/components/layout/SessionProvider', () => ({ useModules: () => m.modules }))

import ShopLink from './ShopLink'

it('links to the shop only while it is open', () => {
  const { rerender } = render(<ShopLink>Back to the shop</ShopLink>)
  expect(screen.getByRole('link', { name: 'Back to the shop' })).toHaveAttribute('href', '/shop')
  m.modules = []
  rerender(<ShopLink>Back to the shop</ShopLink>)
  expect(screen.queryByRole('link')).toBeNull()
})
