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
