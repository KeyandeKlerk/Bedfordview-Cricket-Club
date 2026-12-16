import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { AudiencePicker, askedLabel } from '../AudiencePicker'

const teams = [{ id: 'a', name: 'First XI' }, { id: 'b', name: 'U13 A' }]
const squads = [{ team_id: 'a', player_id: 'p1' }, { team_id: 'a', player_id: 'p2' }, { team_id: 'b', player_id: 'p2' }]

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
