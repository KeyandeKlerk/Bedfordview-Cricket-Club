import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const t = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('../_lib/loadToday', () => ({ loadToday: async () => t.value }))
vi.mock('next/link', () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }))

import AdminToday from '../page'

const match = { id: 'm1', match_date: '2030-01-05T08:00:00Z', team: { id: 't1', name: 'Firsts' }, opponent: { canonical_name: 'Riverside' }, ground: { name: 'Main Oval' }, competition: { name: 'League' } }
const base = { settings: { short_name: 'LDCC' }, tz: 'UTC', isAdmin: false, isCoach: false, isScorer: false, isShop: false, next: null, items: [], scoringOn: true, teamOn: true }

beforeEach(() => { t.value = { ...base } })

it('nothing to fix: All clear, and no match card without a next match', async () => {
  render(await AdminToday())
  expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument()
  expect(screen.getByText('All clear')).toBeInTheDocument()
  expect(screen.queryByText('Next match')).toBeNull()
})

it('a coach sees the three steps; Select XI is the primary action until someone is picked', async () => {
  t.value = { ...base, isCoach: true, isScorer: true, next: { match, windowId: 'w1', picked: 0, isMatchDay: false, counts: { yes: 8, maybe: 2, no: 1, none: 3 } } }
  render(await AdminToday())
  expect(screen.getByText('Firsts vs Riverside')).toBeInTheDocument()
  expect(screen.getByText('8 yes · 2 maybe · 1 no · 3 no answer')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'See answers' })).toHaveAttribute('href', '/admin/availability/w1')
  expect(screen.getByRole('link', { name: 'Select XI' })).toHaveAttribute('href', '/admin/matches/m1/select')
  expect(screen.getByText('Opens on match day')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open scorer' })).toHaveAttribute('href', '/admin/matches/m1/score')
})

it('a scorer sees only the scoring step', async () => {
  t.value = { ...base, isScorer: true, next: { match, windowId: null, picked: 0, isMatchDay: true, counts: null } }
  render(await AdminToday())
  expect(screen.queryByText('Availability')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Select XI' })).toBeNull()
  expect(screen.getByText('Today', { selector: 'span' })).toBeInTheDocument()
})

it('lists what needs attention, each linking to the screen that fixes it', async () => {
  t.value = { ...base, isAdmin: true, items: [
    { key: 'sg', href: '/admin/safeguarding', tone: 'bad', title: 'Safeguarding checks out of date', detail: '1 expired' },
    { key: 'setup', href: '/admin/setup', tone: 'info', title: 'Finish setting up your club', detail: '3 of 9 done', testId: 'setup-banner' },
  ] }
  render(await AdminToday())
  const list = screen.getByRole('region', { name: 'Needs attention' })
  expect(within(list).getByRole('link', { name: /Safeguarding checks out of date/ })).toHaveAttribute('href', '/admin/safeguarding')
  expect(screen.getByTestId('setup-banner')).toHaveAttribute('href', '/admin/setup')
})
