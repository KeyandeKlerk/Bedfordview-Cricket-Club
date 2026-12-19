import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'

const m = vi.hoisted(() => ({
  modules: null as string[] | null,
  fixtures: [] as unknown[], results: [] as unknown[], live: [] as unknown[],
  articles: [] as unknown[], products: [] as unknown[], bat: [] as unknown[], bowl: [] as unknown[],
  settings: { name: 'Riverside Cricket Club', short_name: 'RCC', logo_url: null, timezone: 'Africa/Johannesburg', currency: 'ZAR', social_links: { instagram: 'https://instagram.com/rcc' } } as Record<string, unknown>,
}))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/supabase/server', () => ({ createServerDb: async () => ({}) }))
vi.mock('@/lib/wording-server', () => ({ getWords: async () => wordsFor('club') }))
vi.mock('@/lib/modules-server', () => ({ getEnabledModules: async () => m.modules }))
vi.mock('@/lib/db/club', () => ({
  getClubSettings: async () => m.settings,
  listSeasons: async () => [{ id: 's1', name: '2026/27', is_active: true }],
}))
vi.mock('@/lib/db/cricket', () => ({
  listFixtures: async () => m.fixtures, listResults: async () => m.results, listLiveMatches: async () => m.live,
}))
vi.mock('@/lib/db/content', () => ({ listArticles: async () => m.articles }))
vi.mock('@/lib/db/commerce', () => ({ listProducts: async () => m.products }))
vi.mock('@/lib/db/stats', () => ({ seasonBatting: async () => m.bat, seasonBowling: async () => m.bowl }))

import HomePage from '../page'

const match = (id: string, extra: Record<string, unknown> = {}) => ({
  id, match_date: '2026-12-24T07:30:00Z', our_team_side: 'home', opponent: { canonical_name: 'Hillcrest CC' },
  team: { id: 't1', name: 'First XI', category: 'senior' }, competition: { name: 'Premier League' }, ground: { name: 'Main Oval' },
  overs_per_innings: 20, status: 'upcoming', result_type: null, winning_side: null, result_text: null, ...extra,
})

beforeEach(() => {
  m.modules = null; m.fixtures = []; m.results = []; m.live = []; m.articles = []; m.products = []; m.bat = []; m.bowl = []
})

it('hero: club name, Join the club to membership, See all matches', async () => {
  render(await HomePage())
  expect(screen.getByRole('heading', { level: 1, name: 'Riverside Cricket Club' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Join the club' })).toHaveAttribute('href', '/club/membership')
  expect(screen.getByRole('link', { name: 'See all matches' })).toHaveAttribute('href', '/matches')
  expect(screen.getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://instagram.com/rcc')
})

it('next match card, season tiles, latest results and leaders', async () => {
  m.fixtures = [match('f1')]
  m.results = [match('r1', { status: 'completed', result_type: 'win', winning_side: 'home', result_text: 'RCC won by 20 runs' }),
    match('r2', { status: 'completed', result_type: 'win', winning_side: 'away' })]
  m.bat = [{ player_id: 'p1', player_name: 'Pat Adams', total_runs: 210, innings: 5, team_category: 'senior' }]
  m.bowl = [{ player_id: 'p2', player_name: 'Sam Botha', wickets: 9, matches: 4, team_category: 'senior' }]
  render(await HomePage())
  expect(screen.getByRole('heading', { name: 'RCC v Hillcrest CC', level: 2 })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Match details' })).toHaveAttribute('href', '/matches/f1')
  expect(screen.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute('download')
  expect(screen.getByText('50%')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'This season · 2026/27' })).toBeInTheDocument()
  expect(screen.getByText('Win rate')).toBeInTheDocument()
  const results = screen.getByRole('region', { name: 'Latest results' })
  expect(within(results).getByText('Won')).toBeInTheDocument()
  expect(within(results).getByText('Lost')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Pat Adams/ })).toHaveAttribute('href', '/players/p1')
  expect(screen.getByText(/Most wickets · 9 wickets in 4 matches/)).toBeInTheDocument()
})

it('a live match replaces the next match card', async () => {
  m.fixtures = [match('f1')]
  m.live = [{ match: match('l1', { status: 'in_progress' }), innings: [{ innings_id: 'i1', batting_side: 'home', status: 'in_progress', legal_balls: 40, total_runs: 61, wickets: 2 }], inningsRows: [{ id: 'i1', target: null }] }]
  render(await HomePage())
  expect(screen.getByTestId('home-live-score')).toHaveTextContent('RCC 61/2 (6.4 ov)')
  expect(screen.getByRole('link', { name: 'Follow live' })).toHaveAttribute('href', '/matches/l1')
  expect(screen.queryByRole('link', { name: 'Match details' })).toBeNull()
})

it('follows the modules: no matches, no leaders, no join, no membership band', async () => {
  m.modules = ['media', 'shop']
  m.articles = [{ id: 'a1', slug: 'launch', title: 'Season launch', excerpt: 'All welcome', published_at: '2026-12-01T10:00:00Z' }]
  m.products = [{ id: 'm1', name: 'Senior', category: 'membership', price_cents: 50000 }]
  render(await HomePage())
  expect(screen.queryByRole('link', { name: 'See all matches' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Visit the shop' })).toHaveAttribute('href', '/club/shop')
  expect(screen.getByRole('link', { name: 'Join the Club' })).toHaveAttribute('href', '/register')
  expect(screen.getByRole('link', { name: /Season launch/ })).toHaveAttribute('href', '/news/launch')
  expect(screen.queryByText(/Memberships from/)).toBeNull()
})

it('the membership band shows the lowest price', async () => {
  m.modules = ['memberships']
  m.products = [{ id: 'm1', name: 'Senior', category: 'membership', price_cents: 50000 }, { id: 'm2', name: 'Junior', category: 'membership', price_cents: 20000 }]
  render(await HomePage())
  expect(screen.getByText(/Memberships from R\s?200/)).toBeInTheDocument()
  for (const l of screen.getAllByRole('link', { name: 'See memberships' })) expect(l).toHaveAttribute('href', '/club/membership')
})
