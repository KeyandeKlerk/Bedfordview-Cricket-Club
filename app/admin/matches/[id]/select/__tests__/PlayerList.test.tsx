import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PlayerList } from '../_components/PlayerList'
import type { SelectState } from '../_lib/useSelectXI'

vi.mock('../_lib/useSelectXI', () => ({}))

const state = (membershipsOn: boolean) => ({
  ageFilter: '', setAgeFilter: () => {}, bands: [], match: null, readOnly: false, roTitle: undefined, requireMembership: false, loading: false,
  selectedCount: 0, xiSize: 11, togglePlayer: () => {}, setPickReason: () => {}, membershipsOn,
  players: [{ id: 'p1', first_name: 'Pat', last_name: 'Player', selected: false, is_member: false, avail_status: 'available', position: null }],
}) as unknown as SelectState

it('says who is a member only when the club has memberships', () => {
  const { rerender } = render(<PlayerList s={state(true)} />)
  expect(screen.getByText('No membership')).toBeInTheDocument()
  rerender(<PlayerList s={state(false)} />)
  expect(screen.getByText('Pat Player')).toBeInTheDocument()
  expect(screen.queryByText('No membership')).toBeNull()
})

const pl = (id: string, in_squad: boolean, is_junior = false) => ({ id, first_name: id, last_name: 'X', in_squad, is_junior, selected: false, is_member: true, avail_status: 'available', position: null })
const match = (category: string) => ({ team: { name: 'First XI', category }, competition: null })
const withPlayers = (players: unknown[], category = 'senior') => ({ ...state(false), match: match(category), players }) as unknown as SelectState

it('puts the squad under its own heading, and marks a junior in a senior match', () => {
  render(<PlayerList s={withPlayers([pl('Kim', true, true), pl('Pat', true), pl('Alex', false)])} />)
  expect(screen.getAllByRole('heading').map(h => h.textContent)).toEqual(['First XI squad', 'Other players'])
  expect(screen.getAllByTestId('plays-up')).toHaveLength(1)
  expect(screen.getByTestId('plays-up').closest('.sx-player-row')).toHaveTextContent('Kim')
})

it('has no headings without a squad, and no playing-up mark in a junior match', () => {
  render(<PlayerList s={withPlayers([pl('Kim', false, true)], 'junior')} />)
  expect(screen.queryByRole('heading')).toBeNull()
  expect(screen.queryByTestId('plays-up')).toBeNull()
})
