import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SetupOppXi from '../SetupOppXi'
import type { OppositionPlayerOption } from '@/lib/db/cricket'
import type { MatchPlayer } from '@/lib/cricket/types'

const opt = (id: string, firstName: string, lastName: string, lastPlayed: string | null): OppositionPlayerOption =>
  ({ id, firstName, lastName, name: `${firstName} ${lastName}`, lastPlayed, matches: lastPlayed ? 1 : 0 })
// Deliberately not alphabetical (the server sends last played first).
const LIST = [opt('b', 'Bob', 'Ray', '2026-11-01'), opt('c', 'Cal', 'Moe', '2026-10-01'), opt('a', 'Ann', 'Lee', null)]
const base = { matchId: 'm1', oppSide: 'away' as const }
type State = { drafts: MatchPlayer[]; shortSide: boolean }
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as State
const drafts = (fn: ReturnType<typeof vi.fn>) =>
  last(fn).drafts.map(d => [d.opposition_player_id, d.opposition_name, d.batting_position])
const typeNew = (n: number, first: string, lastName: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: `First name of new player ${n}` }), { target: { value: first } })
  fireEvent.change(screen.getByRole('textbox', { name: `Surname of new player ${n}` }), { target: { value: lastName } })
}

describe('SetupOppXi', () => {
  it('with an empty list shows xiSize new-player rows (first name and surname)', () => {
    render(<SetupOppXi {...base} xiSize={3} list={[]} onChange={vi.fn()} />)
    expect(screen.getAllByRole('textbox', { name: /^First name of new player/ })).toHaveLength(3)
    expect(screen.getAllByRole('textbox', { name: /^Surname of new player/ })).toHaveLength(3)
    expect(screen.queryAllByRole('checkbox').filter(c => !c.getAttribute('data-testid'))).toHaveLength(0)
  })

  it('reports an empty XI on mount', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={3} list={LIST} onChange={onChange} />)
    expect(last(onChange)).toEqual({ drafts: [], shortSide: false })
  })

  it('ticks list players (in tick order) and adds a new player; drafts carry ids or null and both names', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={3} list={LIST} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bob Ray' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    typeNew(1, ' Dan ', 'Poe ')
    expect(drafts(onChange)).toEqual([['b', 'Bob Ray', 1], ['a', 'Ann Lee', 2], [null, 'Dan Poe', 3]])
    const d = last(onChange).drafts[2]
    expect([d.opposition_first_name, d.opposition_last_name]).toEqual(['Dan', 'Poe'])
  })

  it('the list is alphabetical by first name but batting order is tick order', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={3} list={LIST} onChange={onChange} />)
    expect(screen.getAllByRole('checkbox').filter(c => !c.getAttribute('data-testid')).map(c => c.closest('label')!.textContent))
      .toEqual(['Ann Lee', 'Bob Ray', 'Cal Moe'])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cal Moe' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    expect(drafts(onChange)).toEqual([['c', 'Cal Moe', 1], ['a', 'Ann Lee', 2]])
  })

  it('a new player needs both a first name and a surname to count', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bob Ray' }))
    typeNew(1, 'Dan', '')
    expect(last(onChange).drafts).toHaveLength(1)
    typeNew(1, 'Dan', 'Poe')
    expect(last(onChange).drafts).toHaveLength(2)
  })

  it('a typed player who is on the list counts as that player', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bob Ray' }))
    typeNew(1, ' ann', 'LEE ')
    expect(drafts(onChange)).toEqual([['b', 'Bob Ray', 1], ['a', 'Ann Lee', 2]])
  })

  it('a typed player already ticked is not counted twice', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    typeNew(1, 'Ann', 'Lee')
    expect(last(onChange).drafts).toHaveLength(1)
  })

  it('re-entering restores ticks and new players', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onChange={onChange}
      initialPicks={[{ opposition_player_id: 'a', firstName: 'Ann', lastName: 'Lee' }, { opposition_player_id: null, firstName: 'Dan', lastName: 'Poe' }]} />)
    expect(screen.getByRole('checkbox', { name: 'Ann Lee' })).toBeChecked()
    expect(screen.getByDisplayValue('Dan')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Poe')).toBeInTheDocument()
    expect(drafts(onChange)).toEqual([['a', 'Ann Lee', 1], [null, 'Dan Poe', 2]])
  })

  it('a saved player not on this device\'s list keeps their id and exact names when re-entering (amend after start)', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onChange={onChange}
      initialPicks={[{ opposition_player_id: 'a', firstName: 'Ann', lastName: 'Lee' }, { opposition_player_id: 'z', firstName: 'Faf', lastName: 'du Plessis' }]} />)
    expect(screen.getByDisplayValue('Faf')).toBeInTheDocument()
    expect(screen.getByDisplayValue('du Plessis')).toBeInTheDocument()
    const d = last(onChange).drafts[1]
    expect([d.opposition_player_id, d.opposition_first_name, d.opposition_last_name]).toEqual(['z', 'Faf', 'du Plessis'])
  })

  it('a second player with the same name says why it does not count', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={3} list={[]} onChange={onChange} />)
    typeNew(1, 'John', 'Smith')
    typeNew(2, 'john', 'SMITH')
    expect(last(onChange).drafts).toHaveLength(1)
    expect(screen.getByText(/already in the XI/)).toBeInTheDocument()
  })

  it('reports the short side', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={4} list={LIST} onChange={onChange} />)
    fireEvent.click(screen.getByTestId('short-side'))
    expect(last(onChange).shortSide).toBe(true)
  })

  it('a ticked player shows their mark', () => {
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onChange={vi.fn()} marks={{ a: 'captain' }}
      initialPicks={[{ opposition_player_id: 'a', firstName: 'Ann', lastName: 'Lee' }]} />)
    expect(screen.getByText('(C)')).toBeInTheDocument()
  })

  it('a mark is read out to screen readers as a description, not part of the name', () => {
    render(<SetupOppXi {...base} xiSize={2} list={LIST} onChange={vi.fn()} marks={{ a: 'both' }}
      initialPicks={[{ opposition_player_id: 'a', firstName: 'Ann', lastName: 'Lee' }]} />)
    expect(screen.getByRole('checkbox', { name: 'Ann Lee' })).toHaveAccessibleDescription('Captain and keeper')
  })

  it('a typed player with a mark has it read out on their name boxes', () => {
    render(<SetupOppXi {...base} xiSize={2} list={[]} onChange={vi.fn()} marks={{ 'n:dan poe': 'keeper' }}
      initialPicks={[{ opposition_player_id: null, firstName: 'Dan', lastName: 'Poe' }]} />)
    expect(screen.getByRole('textbox', { name: 'First name of new player 1' })).toHaveAccessibleDescription('Keeper')
  })

  it('double spaces are removed from names', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={[]} onChange={onChange} />)
    typeNew(1, ' Mary  Ann ', 'van  der Merwe')
    const d = last(onChange).drafts[0]
    expect([d.opposition_first_name, d.opposition_last_name, d.opposition_name]).toEqual(['Mary Ann', 'van der Merwe', 'Mary Ann van der Merwe'])
  })

  it('names that differ only in spacing or where the surname starts are the same person', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={3} list={[]} onChange={onChange} />)
    typeNew(1, 'Mary Ann', 'Smith')
    typeNew(2, 'Mary', 'Ann  Smith')
    expect(last(onChange).drafts).toHaveLength(1)
    expect(screen.getByText(/already in the XI/)).toBeInTheDocument()
  })

  it('a typed name split differently from the list still picks that list player', () => {
    const onChange = vi.fn()
    render(<SetupOppXi {...base} xiSize={2} list={[opt('m', 'Mary Ann', 'Smith', null)]} onChange={onChange} />)
    typeNew(1, 'Mary', 'Ann Smith')
    expect(drafts(onChange)).toEqual([['m', 'Mary Ann Smith', 1]])
  })

  it('+ Add player adds another new-player row', () => {
    render(<SetupOppXi {...base} xiSize={3} list={LIST} onChange={vi.fn()} />)
    expect(screen.queryByRole('textbox', { name: 'First name of new player 2' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '+ Add player' }))
    expect(screen.getByRole('textbox', { name: 'First name of new player 2' })).toBeInTheDocument()
  })
})
