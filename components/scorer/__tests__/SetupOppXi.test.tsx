import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SetupOppXi from '../SetupOppXi'
import type { OppositionPlayerOption } from '@/lib/db/cricket'

const opt = (id: string, firstName: string, lastName: string, lastPlayed: string | null): OppositionPlayerOption =>
  ({ id, firstName, lastName, name: `${firstName} ${lastName}`, lastPlayed, matches: lastPlayed ? 1 : 0 })
const LIST = [opt('a', 'Ann', 'Lee', '2026-11-01'), opt('b', 'Bob', 'Ray', '2026-10-01'), opt('c', 'Cal', 'Moe', null)]
const base = { matchId: 'm1', oppSide: 'away' as const }
type Draft = { opposition_player_id: string | null; opposition_name: string; opposition_first_name: string; opposition_last_name: string; batting_position: number }
const drafts = (fn: ReturnType<typeof vi.fn>) =>
  (fn.mock.calls[0][0] as Draft[]).map(d => [d.opposition_player_id, d.opposition_name, d.batting_position])
const typeNew = (n: number, first: string, last: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: `First name of new player ${n}` }), { target: { value: first } })
  fireEvent.change(screen.getByRole('textbox', { name: `Surname of new player ${n}` }), { target: { value: last } })
}

describe('SetupOppXi', () => {
  it('with an empty list shows xiSize new-player rows (first name and surname)', () => {
    render(<SetupOppXi {...base} xiSize={3} list={[]} onComplete={vi.fn()} />)
    expect(screen.getAllByRole('textbox', { name: /^First name of new player/ })).toHaveLength(3)
    expect(screen.getAllByRole('textbox', { name: /^Surname of new player/ })).toHaveLength(3)
    expect(screen.queryAllByRole('checkbox').filter(c => !c.getAttribute('data-testid'))).toHaveLength(0)
  })

  it('ticks list players (in tick order) and adds a new player; drafts carry ids or null and both names', () => {
    const onComplete = vi.fn()
    render(<SetupOppXi {...base} xiSize={3} list={LIST} onComplete={onComplete} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bob Ray' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    typeNew(1, ' Dan ', 'Poe ')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (3/3) →' }))
    expect(drafts(onComplete)).toEqual([['b', 'Bob Ray', 1], ['a', 'Ann Lee', 2], [null, 'Dan Poe', 3]])
    const last = (onComplete.mock.calls[0][0] as Draft[])[2]
    expect([last.opposition_first_name, last.opposition_last_name]).toEqual(['Dan', 'Poe'])
  })

  it('a new player needs both a first name and a surname to count', () => {
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onComplete={vi.fn()} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bob Ray' }))
    typeNew(1, 'Dan', '')
    expect(screen.getByRole('button', { name: 'Confirm (1/2) →' })).toBeDisabled()
    typeNew(1, 'Dan', 'Poe')
    expect(screen.getByRole('button', { name: 'Confirm (2/2) →' })).toBeEnabled()
  })

  it('a typed player who is on the list ticks that player instead of adding a new one', () => {
    const onComplete = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onComplete={onComplete} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bob Ray' }))
    typeNew(1, ' ann', 'LEE ')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (2/2) →' }))
    expect(drafts(onComplete)).toEqual([['b', 'Bob Ray', 1], ['a', 'Ann Lee', 2]])
  })

  it('a typed player already ticked is not counted twice', () => {
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onComplete={vi.fn()} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    typeNew(1, 'Ann', 'Lee')
    expect(screen.getByRole('button', { name: 'Confirm (1/2) →' })).toBeDisabled()
  })

  it('re-entering restores ticks and new players', () => {
    const onComplete = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onComplete={onComplete}
      initialPicks={[{ opposition_player_id: 'a', firstName: 'Ann', lastName: 'Lee' }, { opposition_player_id: null, firstName: 'Dan', lastName: 'Poe' }]} />)
    expect(screen.getByRole('checkbox', { name: 'Ann Lee' })).toBeChecked()
    expect(screen.getByDisplayValue('Dan')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Poe')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (2/2) →' }))
    expect(drafts(onComplete)).toEqual([['a', 'Ann Lee', 1], [null, 'Dan Poe', 2]])
  })

  it('a saved player not on this device\'s list keeps their id and exact names when re-entering (amend after start)', () => {
    const onComplete = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onComplete={onComplete}
      initialPicks={[{ opposition_player_id: 'a', firstName: 'Ann', lastName: 'Lee' }, { opposition_player_id: 'z', firstName: 'Faf', lastName: 'du Plessis' }]} />)
    expect(screen.getByDisplayValue('Faf')).toBeInTheDocument()
    expect(screen.getByDisplayValue('du Plessis')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (2/2) →' }))
    const d = (onComplete.mock.calls[0][0] as Draft[])[1]
    expect([d.opposition_player_id, d.opposition_first_name, d.opposition_last_name]).toEqual(['z', 'Faf', 'du Plessis'])
  })

  it('a second player with the same name says why it does not count', () => {
    render(<SetupOppXi {...base} xiSize={3} list={[]} onComplete={vi.fn()} />)
    typeNew(1, 'John', 'Smith')
    typeNew(2, 'john', 'SMITH')
    expect(screen.getByRole('button', { name: 'Confirm (1/3) →' })).toBeDisabled()
    expect(screen.getByText(/already in the XI/)).toBeInTheDocument()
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

  it('+ Add player adds another new-player row', () => {
    render(<SetupOppXi {...base} xiSize={3} list={LIST} onComplete={vi.fn()} />)
    expect(screen.queryByRole('textbox', { name: 'First name of new player 2' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '+ Add player' }))
    expect(screen.getByRole('textbox', { name: 'First name of new player 2' })).toBeInTheDocument()
  })
})
