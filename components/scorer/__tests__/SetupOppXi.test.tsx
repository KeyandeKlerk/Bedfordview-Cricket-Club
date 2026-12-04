import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SetupOppXi from '../SetupOppXi'
import type { OppositionPlayerOption } from '@/lib/db/cricket'

const LIST: OppositionPlayerOption[] = [
  { id: 'a', name: 'Ann Lee', lastPlayed: '2026-11-01', matches: 2 },
  { id: 'b', name: 'Bob Ray', lastPlayed: '2026-10-01', matches: 1 },
  { id: 'c', name: 'Cal Moe', lastPlayed: null, matches: 0 },
]
const base = { matchId: 'm1', oppSide: 'away' as const }
const drafts = (fn: ReturnType<typeof vi.fn>) =>
  (fn.mock.calls[0][0] as { opposition_player_id: string | null; opposition_name: string; batting_position: number }[])
    .map(d => [d.opposition_player_id, d.opposition_name, d.batting_position])

describe('SetupOppXi', () => {
  it('with an empty list shows xiSize name boxes, as before', () => {
    render(<SetupOppXi {...base} xiSize={3} list={[]} onComplete={vi.fn()} />)
    for (let i = 1; i <= 3; i++) expect(screen.getByPlaceholderText(`Player ${i}`)).toBeInTheDocument()
    expect(screen.queryAllByRole('checkbox').filter(c => !c.getAttribute('data-testid'))).toHaveLength(0)
  })

  it('ticks list players (in tick order) and adds a new name; drafts carry ids or null', () => {
    const onComplete = vi.fn()
    render(<SetupOppXi {...base} xiSize={3} list={LIST} onComplete={onComplete} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bob Ray' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    fireEvent.change(screen.getByPlaceholderText('Player 1'), { target: { value: ' Dan Poe ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (3/3) →' }))
    expect(drafts(onComplete)).toEqual([['b', 'Bob Ray', 1], ['a', 'Ann Lee', 2], [null, 'Dan Poe', 3]])
  })

  it('a typed name that is on the list ticks that player instead of adding a new one', () => {
    const onComplete = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onComplete={onComplete} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bob Ray' }))
    fireEvent.change(screen.getByPlaceholderText('Player 1'), { target: { value: ' ann LEE ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (2/2) →' }))
    expect(drafts(onComplete)).toEqual([['b', 'Bob Ray', 1], ['a', 'Ann Lee', 2]])
  })

  it('a typed name already ticked is not counted twice', () => {
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onComplete={vi.fn()} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    fireEvent.change(screen.getByPlaceholderText('Player 1'), { target: { value: 'Ann Lee' } })
    expect(screen.getByRole('button', { name: 'Confirm (1/2) →' })).toBeDisabled()
  })

  it('re-entering restores ticks and new names', () => {
    const onComplete = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onComplete={onComplete}
      initialPicks={[{ opposition_player_id: 'a', name: 'Ann Lee' }, { opposition_player_id: null, name: 'Dan Poe' }]} />)
    expect(screen.getByRole('checkbox', { name: 'Ann Lee' })).toBeChecked()
    expect(screen.getByDisplayValue('Dan Poe')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (2/2) →' }))
    expect(drafts(onComplete)).toEqual([['a', 'Ann Lee', 1], [null, 'Dan Poe', 2]])
  })

  it('a short side allows 2 to xiSize players', () => {
    const onComplete = vi.fn()
    render(<SetupOppXi {...base} xiSize={4} list={LIST} onComplete={onComplete} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cal Moe' }))
    expect(screen.getByRole('button', { name: 'Confirm (2/4) →' })).toBeDisabled()
    fireEvent.click(screen.getByTestId('short-side'))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (2/4) →' }))
    expect(onComplete.mock.calls[0][1]).toBe(true)
    expect(drafts(onComplete)).toEqual([['a', 'Ann Lee', 1], ['c', 'Cal Moe', 2]])
  })

  it('+ Add player adds another new-name box', () => {
    render(<SetupOppXi {...base} xiSize={3} list={LIST} onComplete={vi.fn()} />)
    expect(screen.queryByPlaceholderText('Player 2')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '+ Add player' }))
    expect(screen.getByPlaceholderText('Player 2')).toBeInTheDocument()
  })
})
