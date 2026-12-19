import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import PlayersList, { styleLine } from '../_components/PlayersList'

const p = (id: string, display_name: string, extra = {}) =>
  ({ id, display_name, batting_style: null, bowling_style: null, jersey_number: null, is_active: true, is_junior: false, playing_role: null, ...extra })

it('lists everyone with a link to their page, and finds by name', () => {
  render(<PlayersList players={[p('a', 'Pat Adams', { batting_style: 'Right-hand bat', jersey_number: 7 }), p('b', 'Sam Botha')]} />)
  expect(screen.getByRole('link', { name: /Pat Adams/ })).toHaveAttribute('href', '/players/a')
  expect(screen.getByText('#7 · Right-hand bat')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Find a player'), { target: { value: 'bot' } })
  expect(screen.queryByRole('link', { name: /Pat Adams/ })).toBeNull()
  expect(screen.getByRole('link', { name: /Sam Botha/ })).toBeInTheDocument()
  expect(screen.getByText('1 player')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Find a player'), { target: { value: 'zz' } })
  expect(screen.getByText(/No player called/)).toBeInTheDocument()
})

it('empty', () => {
  render(<PlayersList players={[]} />)
  expect(screen.getByText('No players to show yet.')).toBeInTheDocument()
})

it('styleLine', () => {
  expect(styleLine({ batting_style: null, bowling_style: 'Left-arm spin', jersey_number: null })).toBe('Left-arm spin')
})
