import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'

const m = vi.hoisted(() => ({ sub: vi.fn(), replace: vi.fn(), params: new URLSearchParams() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace }), usePathname: () => '/matches', useSearchParams: () => m.params }))
vi.mock('@/components/layout/SessionProvider', () => ({ useClub: () => ({ name: 'Club', shortName: 'CC', timezone: 'Africa/Johannesburg' }) }))
vi.mock('@/components/share/SubscribeCalendar', () => ({ default: ({ filter }: { filter?: object }) => { m.sub(filter); return null } }))
vi.mock('../_components/LiveMatches', () => ({ default: () => null }))

import MatchesList from '../_components/MatchesList'

const first = { id: 'first', name: 'First XI', category: 'senior', is_active: true }
const second = { id: 'second', name: 'Second XI', category: 'senior', is_active: true }
const kids = { id: 'kids', name: 'U13 A', category: 'junior', is_active: true }
const match = (id: string, team: typeof first, opponent: string, extra: object = {}) => ({
  id, team, match_date: '2030-01-05T08:00:00Z', opponent: { canonical_name: opponent }, ground: { name: 'Main Oval' }, competition: null,
  match_format: 't20', overs_per_innings: 20, status: 'upcoming', our_team_side: 'home', result_type: null, winning_side: null, result_text: null, ...extra,
})
const fixtures = [match('1', first, 'Riverside'), match('2', second, 'Hillcrest'), match('3', kids, 'Lakeside')]
const results = [
  match('4', first, 'Oakdale', { status: 'completed', match_date: '2029-12-01T08:00:00Z', result_type: 'win', winning_side: 'away', our_team_side: 'away', result_text: 'CC won by 5 wickets' }),
]

function show(props: Partial<ComponentProps<typeof MatchesList>> = {}) {
  return render(<MatchesList fixtures={fixtures as never} results={results as never} teams={[first, second, kids]} seasons={[{ id: 's1', name: '2029/30' }]}
    currentSeasonId="s1" view="upcoming" fallbackView="upcoming" teamId="" category="" showCategory liveOn {...props} />)
}

beforeEach(() => { vi.clearAllMocks(); m.params = new URLSearchParams() })

it('upcoming: grouped by month, home side first, a row per match linking to its page', () => {
  show()
  expect(screen.getByRole('heading', { name: 'January 2030' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /CC v Riverside/ })).toHaveAttribute('href', '/matches/1')
  expect(screen.getByRole('radio', { name: 'Upcoming 3' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('radio', { name: 'Results 1' })).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: /^Actions for/ })).toHaveLength(3)
})

it('results: the club was away, so the opponent is named first; the badge says Won', () => {
  show({ view: 'results' })
  const row = screen.getByRole('link', { name: /Oakdale v CC/ })
  expect(row).toHaveTextContent('Won')
  expect(row).toHaveTextContent('CC won by 5 wickets')
})

it('narrows to the team in the link; an unknown team narrows nothing', () => {
  m.params = new URLSearchParams('team=second')
  const { unmount } = show({ teamId: 'second' })
  expect(screen.getByText(/Hillcrest/)).toBeInTheDocument()
  expect(screen.queryByText(/Riverside/)).toBeNull()
  expect(screen.getByLabelText('Team')).toHaveValue('second')
  expect(m.sub).toHaveBeenLastCalledWith({ team: 'second' })
  unmount()
  show({ teamId: 'merged-away' })
  expect(screen.getByText(/Riverside/)).toBeInTheDocument()
  expect(screen.getByText(/Hillcrest/)).toBeInTheDocument()
})

it('junior: only junior matches and junior teams; a senior team in the link is let go', () => {
  show({ category: 'junior', teamId: 'first' })
  expect(screen.getByText(/Lakeside/)).toBeInTheDocument()
  expect(screen.queryByText(/Riverside/)).toBeNull()
  expect(screen.queryByLabelText('Team')).toBeNull()
  expect(m.sub).toHaveBeenLastCalledWith({ category: 'junior' })
})

it('one team: no team filter; juniors off: no age filter', () => {
  show({ fixtures: [fixtures[0]] as never, results: [], teams: [first], showCategory: false })
  expect(screen.queryByLabelText('Team')).toBeNull()
  expect(screen.queryByLabelText('Age')).toBeNull()
})

it('results offer the other seasons and all seasons', () => {
  show({ view: 'results', seasons: [{ id: 's1', name: '2029/30' }, { id: 's0', name: '2028/29' }] })
  const season = screen.getByLabelText('Season')
  expect(within(season).getAllByRole('option').map((o) => o.textContent)).toEqual(['2029/30', '2028/29', 'All seasons'])
})

it('a retired team from the link has none, rather than everyone\'s', () => {
  m.params = new URLSearchParams('team=old')
  show({ teams: [first, second, { ...kids, id: 'old', name: 'Old XI', is_active: false }], teamId: 'old' })
  expect(screen.getByText('No fixtures coming up.')).toBeInTheDocument()
  expect(screen.getByLabelText('Team')).toHaveValue('old')
})

it('nothing to show: one sentence', () => {
  show({ fixtures: [], view: 'upcoming' })
  expect(screen.getByText('No fixtures coming up.')).toBeInTheDocument()
})
