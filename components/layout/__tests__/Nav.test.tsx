import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'

const m = vi.hoisted(() => ({ modules: null as string[] | null, userId: null as string | null, type: 'club' as 'club' | 'school' }))
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ refresh: () => {} }) }))
// eslint-disable-next-line @next/next/no-img-element -- a stand-in for next/image
vi.mock('next/image', () => ({ default: (p: { src: string; alt: string; className?: string }) => <img src={p.src} alt={p.alt} className={p.className} /> }))
vi.mock('@/components/layout/SessionProvider', () => ({
  useWords: () => wordsFor(m.type),
  useModules: () => m.modules,
  useSession: () => ({ userId: m.userId, email: m.userId ? 'pat@example.com' : null, capabilities: [], roles: [] }),
}))
vi.mock('@/components/layout/NotificationBell', () => ({ default: () => null }))
vi.mock('@/components/layout/ThemeToggle', () => ({ default: () => null }))
vi.mock('@/components/scorer/useOfflineShell', () => ({ clearOfflineScorerData: async () => {} }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({ auth: { signOut: async () => {} } }) }))

import Nav from '../Nav'

const club = { name: 'Riverside Cricket Club', shortName: 'RCC', logoUrl: null as string | null }
// jsdom is 1024px wide: the Nav's own media query hides the bar's links there, hence hidden: true.
const bar = () => document.querySelector('nav') as HTMLElement

beforeEach(() => { m.modules = null; m.userId = null; m.type = 'club' })

it('shows the crest beside the club name, or the short name in a tile without one (B11)', () => {
  const { rerender } = render(<Nav club={club} />)
  const home = within(bar()).getByRole('link', { name: 'Riverside Cricket Club', hidden: true })
  expect(home).toHaveAttribute('href', '/')
  expect(home.querySelector('.nav-crest-text')).toHaveTextContent('RCC')
  rerender(<Nav club={{ ...club, logoUrl: 'https://example.com/crest.png' }} />)
  expect(home.querySelector('img')).toHaveAttribute('src', 'https://example.com/crest.png')
  expect(home.querySelector('.nav-crest-text')).toBeNull()
})

it('signed out: Sign in, and Join the club to membership only when memberships are on', () => {
  m.modules = ['matches', 'memberships']
  const { unmount } = render(<Nav club={club} />)
  expect(within(bar()).getByRole('link', { name: 'Sign in', hidden: true })).toHaveAttribute('href', '/login')
  expect(within(bar()).getByRole('link', { name: 'Join the club', hidden: true })).toHaveAttribute('href', '/club/membership')
  unmount()
  m.modules = ['matches', 'shop']
  render(<Nav club={club} />)
  expect(screen.queryByRole('link', { name: 'Join the club', hidden: true })).toBeNull()
  expect(within(bar()).getByRole('link', { name: 'Sign in', hidden: true })).toBeInTheDocument()
})

it('the five menu items, and no live pill', () => {
  render(<Nav club={club} />)
  const links = within(document.querySelector('.nav-links') as HTMLElement).getAllByRole('link', { hidden: true }).map(l => l.textContent)
  expect(links).toEqual(['Matches', 'Players', 'Stats', 'News', 'Club'])
  expect(screen.queryByText(/^Live/)).toBeNull()
})

it('a school says Join the school and School', () => {
  m.type = 'school'
  render(<Nav club={club} />)
  expect(within(bar()).getByRole('link', { name: 'Join the school', hidden: true })).toBeInTheDocument()
  expect(within(bar()).getByRole('link', { name: 'School', hidden: true })).toBeInTheDocument()
})
