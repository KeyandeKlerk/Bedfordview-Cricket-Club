import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import OpenersPicker, { resolveOpeners } from '../OpenersPicker'
import type { MatchPlayer } from '@/lib/cricket/types'
import { pickPlayer } from './pickPlayer'

const mp = (id: string, pos: number | null, side: 'home' | 'away' = 'home'): MatchPlayer => ({
  id, match_id: 'm1', player_id: id, opposition_name: null, side, batting_position: pos, actual_batting_position: null, is_captain: false, is_keeper: false,
})
// Batting order: Zed (1), Amy (2), Bob (3).
const BATTERS = [mp('zed', 1), mp('amy', 2), mp('bob', 3)]
const BOWLERS = [mp('xan', null, 'away'), mp('cal', null, 'away')]
const NAMES: Record<string, string> = { zed: 'Zed Zulu', amy: 'Amy Adams', bob: 'Bob Botha', xan: 'Xan Xu', cal: 'Cal Cele' }
const name = (id: string) => NAMES[id] ?? id

describe('resolveOpeners', () => {
  it('fills both slots from batting positions 1 and 2', () => {
    expect(resolveOpeners(BATTERS, null, null)).toEqual(['zed', 'amy'])
    expect(resolveOpeners([mp('bob', 3), mp('amy', 2), mp('zed', 1)], null, null)).toEqual(['zed', 'amy'])
  })

  it('never repeats a batter and ignores players not in the list', () => {
    expect(resolveOpeners(BATTERS, 'amy', null)).toEqual(['amy', 'zed'])
    expect(resolveOpeners(BATTERS, null, 'zed')).toEqual(['amy', 'zed'])
    expect(resolveOpeners(BATTERS, 'gone', 'bob')).toEqual(['zed', 'bob'])
    expect(resolveOpeners([mp('zed', 1)], null, null)).toEqual(['zed', null])
    expect(resolveOpeners([mp('a', null), mp('b', null)], null, null)).toEqual([null, null])
  })
})

describe('OpenersPicker', () => {
  function renderPicker(bowler: string | null = null) {
    const onChange = vi.fn()
    const [striker, nonStriker] = resolveOpeners(BATTERS, null, null)
    render(<OpenersPicker batters={BATTERS} bowlers={BOWLERS} playerName={name}
      striker={striker} nonStriker={nonStriker} bowler={bowler} onChange={onChange} />)
    return onChange
  }

  it('rows: On strike and Non-striker preselected, Opening bowler not', () => {
    renderPicker()
    expect(screen.getByRole('button', { name: 'On strike Zed Zulu' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Non-striker Amy Adams' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Opening bowler Choose…' })).toBeInTheDocument()
  })

  it('the sheet lists the current pick first, the rest alphabetical, and confirms a change', () => {
    const onChange = renderPicker()
    fireEvent.click(screen.getByRole('button', { name: /^On strike/ }))
    const sheet = screen.getByRole('dialog', { name: 'Choose Opener' })
    const rows = within(sheet).getAllByRole('button').filter(b => b.hasAttribute('data-id'))
    expect(rows.map(r => r.getAttribute('data-id'))).toEqual(['zed', 'bob']) // Amy is the non-striker
    pickPlayer(sheet, 'Bob Botha')
    expect(onChange).toHaveBeenCalledWith({ striker: 'bob', nonStriker: 'amy', bowler: null })
  })

  it('the bowler sheet is alphabetical with nothing chosen', () => {
    const onChange = renderPicker()
    fireEvent.click(screen.getByRole('button', { name: /^Opening bowler/ }))
    const sheet = screen.getByRole('dialog', { name: 'Select Bowler' })
    expect(within(sheet).getAllByRole('button').filter(b => b.hasAttribute('data-id')).map(r => r.getAttribute('data-id'))).toEqual(['cal', 'xan'])
    expect(within(sheet).getByRole('button', { name: 'Choose a player' })).toBeDisabled()
    pickPlayer(sheet, 'Xan Xu')
    expect(onChange).toHaveBeenCalledWith({ striker: 'zed', nonStriker: 'amy', bowler: 'xan' })
  })
})
