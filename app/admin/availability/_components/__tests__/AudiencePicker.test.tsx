import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { AudiencePicker, askedLabel } from '../AudiencePicker'

const teams = [{ id: 'a', name: 'First XI' }, { id: 'b', name: 'U13 A' }]
const squads = [{ team_id: 'a', player_id: 'p1', reachable: true }, { team_id: 'a', player_id: 'p2', reachable: true }, { team_id: 'b', player_id: 'p2', reachable: true }]

it('asks everyone unless teams are chosen', async () => {
  const onChange = vi.fn()
  render(<AudiencePicker teams={teams} squads={squads} value={null} onChange={onChange} />)
  expect(screen.getByRole('radio', { name: 'Everyone' })).toBeChecked()
  expect(screen.queryByRole('checkbox')).toBeNull()
  await userEvent.click(screen.getByRole('radio', { name: 'Chosen teams' }))
  expect(onChange).toHaveBeenCalledWith([])
})

it('counts a player in two chosen teams once', () => {
  render(<AudiencePicker teams={teams} squads={squads} value={['a', 'b']} onChange={vi.fn()} />)
  expect(screen.getByText('2 players will be asked.')).toBeInTheDocument()
})

it('warns when the chosen teams have no squad yet', () => {
  render(<AudiencePicker teams={teams} squads={[]} value={['a']} onChange={vi.fn()} />)
  expect(screen.getByRole('alert')).toHaveTextContent(/no squad/i)
})

it('names who a sent request went to', () => {
  expect(askedLabel(null, teams)).toBe('Everyone')
  expect(askedLabel(['b', 'a'], teams)).toBe('First XI, U13 A')
  expect(askedLabel([], teams)).toBe('Nobody: its teams were deleted')
})

it('says how many of them have no way to see the request', () => {
  render(<AudiencePicker teams={teams} squads={[...squads, { team_id: 'a', player_id: 'p3', reachable: false }]} value={['a']} onChange={vi.fn()} />)
  expect(screen.getByText(/3 players will be asked/)).toHaveTextContent('1 of them has no login or guardian, so will not get it')
})

it('says nothing about numbers until the squads are loaded', () => {
  render(<AudiencePicker teams={teams} squads={null} value={['a']} onChange={vi.fn()} />)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByText(/will be asked/)).toBeNull()
})
