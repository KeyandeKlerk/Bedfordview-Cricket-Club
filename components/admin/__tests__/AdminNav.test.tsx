import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import AdminNav, { type NavItem } from '../AdminNav'

let pathname = '/admin'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
}))

const sections: NavItem[] = [
  { key: 'matches', label: 'Fixtures and results', href: '/admin/matches', group: 'match' },
  { key: 'players', label: 'Players', href: '/admin/players', group: 'people' },
  { key: 'orders', label: 'Orders', href: '/admin/orders', group: 'club' },
]

beforeEach(() => { pathname = '/admin' })

describe('AdminNav', () => {
  it('lists Today, then the sections under their groups; empty groups are left out', () => {
    render(<AdminNav sections={sections}><p>page</p></AdminNav>)
    const nav = screen.getByRole('navigation', { name: 'Admin sections' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent?.trim())).toEqual(['Today', 'Fixtures and results', 'Players', 'Orders'])
    expect(within(nav).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Match day', 'People', 'Club'])
    expect(within(nav).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  })

  it('marks the section for the current client pathname and names it in the phone bar', () => {
    pathname = '/admin/orders/123'
    const { rerender } = render(<AdminNav sections={sections}><p>page</p></AdminNav>)
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('Admin · Orders')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Today' })).toHaveAttribute('href', '/admin')
    pathname = '/admin/players'
    rerender(<AdminNav sections={sections}><p>page</p></AdminNav>)
    expect(screen.getByRole('link', { name: 'Players' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Orders' })).not.toHaveAttribute('aria-current')
  })

  it('the phone Sections button opens and closes the list', () => {
    render(<AdminNav sections={sections}><p>page</p></AdminNav>)
    const button = screen.getByRole('button', { name: 'Sections' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
  })

  it('hides the menu on the scorer and MFA screens but shows it again after navigating away', () => {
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
