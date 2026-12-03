import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import AdminNav from '../AdminNav'

let pathname = '/admin'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))
vi.mock('next/link', () => ({
  default: ({ children, href, style }: { children: React.ReactNode; href: string; style?: React.CSSProperties }) => (
    <a href={href} style={style}>{children}</a>
  ),
}))

const sections = [
  { key: 'players', label: 'Players', href: '/admin/players' },
  { key: 'orders', label: 'Orders', href: '/admin/orders' },
]

beforeEach(() => { pathname = '/admin' })

describe('AdminNav', () => {
  it('highlights_the_section_for_the_current_client_pathname', () => {
    pathname = '/admin/orders/123'
    const { rerender } = render(<AdminNav sections={sections}><p>page</p></AdminNav>)
    const active = (label: string) => screen.getByText(label).getAttribute('style') ?? ''
    expect(active('Orders')).toContain('var(--blue-dim)')
    expect(active('Players')).not.toContain('var(--blue-dim)')
    // soft navigation: same layout instance, new pathname
    pathname = '/admin/players'
    rerender(<AdminNav sections={sections}><p>page</p></AdminNav>)
    expect(active('Players')).toContain('var(--blue-dim)')
    expect(active('Orders')).not.toContain('var(--blue-dim)')
  })

  it('hides_the_bar_on_the_scorer_and_mfa_screens_but_shows_it_again_after_navigating_away', () => {
    pathname = '/admin/mfa'
    const { rerender } = render(<AdminNav sections={sections}><p>page</p></AdminNav>)
    expect(screen.queryByRole('navigation', { name: 'Admin sections' })).toBeNull()
    pathname = '/admin/players'
    rerender(<AdminNav sections={sections}><p>page</p></AdminNav>)
    expect(screen.getByRole('navigation', { name: 'Admin sections' })).toBeTruthy()
    pathname = '/admin/matches/abc/score'
    rerender(<AdminNav sections={sections}><p>page</p></AdminNav>)
    expect(screen.queryByRole('navigation', { name: 'Admin sections' })).toBeNull()
  })
})
