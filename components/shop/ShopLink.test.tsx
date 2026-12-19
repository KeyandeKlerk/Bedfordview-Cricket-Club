import { render, screen } from '@testing-library/react'
import { wordsFor } from '@/lib/wording'
import { expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ modules: ['shop'] as string[] | null }))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useModules: () => m.modules }))

import ShopLink from './ShopLink'

it('links to the shop page while it sells anything', () => {
  const { rerender } = render(<ShopLink>Back to the shop</ShopLink>)
  expect(screen.getByRole('link', { name: 'Back to the shop' })).toHaveAttribute('href', '/club/shop')
  m.modules = ['memberships']
  rerender(<ShopLink>Back to the shop</ShopLink>)
  expect(screen.getByRole('link')).toHaveAttribute('href', '/club/membership')
  m.modules = []
  rerender(<ShopLink>Back to the shop</ShopLink>)
  expect(screen.queryByRole('link')).toBeNull()
})
