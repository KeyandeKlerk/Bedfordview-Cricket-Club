import { describe, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'
import { fireEvent, render, screen } from '@testing-library/react'
import SetupBccXi from '../SetupBccXi'
import type { MatchPlayer } from '@/lib/cricket/types'

vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClub: () => ({ shortName: 'TCC' }) }))

const p = (id: string, first_name: string, last_name: string, pre?: number) =>
  ({ id, first_name, last_name, ...(pre ? { _preselected: true, _position: pre } : {}) })
// Not alphabetical; the coach picked Zed first, then Bea.
const ROSTER = [p('z', 'Zed', 'Ali', 1), p('c', 'Cal', 'Moe'), p('b', 'Bea', 'Fox', 2), p('a', 'Ann', 'Lee')]
const base = { matchId: 'm1', ourSide: 'home' as const }
type State = { drafts: MatchPlayer[]; shortSide: boolean }
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as State
const order = (fn: ReturnType<typeof vi.fn>) => last(fn).drafts.map(d => [d.player_id, d.batting_position])
const rows = () => screen.getAllByRole('checkbox').filter(c => !c.getAttribute('data-testid')).map(c => c.closest('label')!.textContent)

describe('SetupBccXi', () => {
  it("reports the coach's selection on mount in the coach's order", () => {
    const onChange = vi.fn()
    render(<SetupBccXi {...base} xiSize={3} availablePlayers={ROSTER} onChange={onChange} />)
    expect(order(onChange)).toEqual([['z', 1], ['b', 2]])
    expect(last(onChange).shortSide).toBe(false)
  })

  it("a player ticked later bats after the coach's picks", () => {
    const onChange = vi.fn()
    render(<SetupBccXi {...base} xiSize={3} availablePlayers={ROSTER} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    expect(order(onChange)).toEqual([['z', 1], ['b', 2], ['a', 3]])
  })

  it('the list is alphabetical by first name but batting order is tick order', () => {
    const onChange = vi.fn()
    render(<SetupBccXi {...base} xiSize={3} availablePlayers={ROSTER.map(r => ({ ...r, _preselected: false }))} onChange={onChange} />)
    expect(rows()).toEqual(['Ann Lee', 'Bea Fox', 'Cal Moe', 'Zed Ali'])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cal Moe' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ann Lee' }))
    expect(order(onChange)).toEqual([['c', 1], ['a', 2]])
  })

  it('re-entering keeps the current batting order', () => {
    const onChange = vi.fn()
    render(<SetupBccXi {...base} xiSize={3} availablePlayers={ROSTER} initialPlayerIds={['c', 'a']} onChange={onChange} />)
    expect(order(onChange)).toEqual([['c', 1], ['a', 2]])
  })

  it('short side is reported', () => {
    const onChange = vi.fn()
    render(<SetupBccXi {...base} xiSize={3} availablePlayers={ROSTER} onChange={onChange} />)
    fireEvent.click(screen.getByTestId('short-side'))
    expect(last(onChange).shortSide).toBe(true)
  })

  it('a ticked player shows their mark, read out as a description', () => {
    render(<SetupBccXi {...base} xiSize={3} availablePlayers={ROSTER} onChange={vi.fn()} marks={{ z: 'captain', b: 'keeper' }} />)
    expect(screen.getByText('(C)')).toBeInTheDocument()
    expect(screen.getByText('(†)')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Zed Ali' })).toHaveAccessibleDescription('Captain')
    expect(screen.getByRole('checkbox', { name: 'Bea Fox' })).toHaveAccessibleDescription('Keeper')
  })
})
