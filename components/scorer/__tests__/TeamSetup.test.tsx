import { describe, expect, it, vi } from 'vitest'
import { wordsFor } from '@/lib/wording'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import TeamSetup from '../TeamSetup'
import type { MatchPlayer } from '@/lib/cricket/types'

vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useClub: () => ({ shortName: 'LDCC' }) }))

const ROSTER = [
  { id: 'pp', first_name: 'Pat', last_name: 'Player' },
  { id: 'aa', first_name: 'Alex', last_name: 'Adams' },
  { id: 'zz', first_name: 'Zoe', last_name: 'Zulu' },
]
const base = {
  matchId: 'm1', ourSide: 'home' as const, ourName: 'LDCC', oppName: 'Reiger Park', xiSize: 2,
  availablePlayers: ROSTER, initialOurIds: [] as string[], oppositionList: [], initialOppPicks: [],
  initialShortSides: { home: false, away: false }, initialFlags: { captain: {}, keeper: {} },
}
/** Opens a side's XI sheet from its row on "Ready to score?". */
const openXI = (side: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^(Pick|Change|Review) ${side} XI$`) }))
const row = (which: 'ours' | 'opp') => screen.getByTestId(`xi-row-${which}`)
const tick = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name }))
const pick = (label: string, text: string) => {
  const sel = screen.getByRole('combobox', { name: label }) as HTMLSelectElement
  const opt = Array.from(sel.options).find(o => o.text === text)!
  fireEvent.change(sel, { target: { value: opt.value } })
}
const selected = (label: string) => {
  const sel = screen.getByRole('combobox', { name: label }) as HTMLSelectElement
  return sel.options[sel.selectedIndex].text
}
const typeNew = (n: number, first: string, last: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: `First name of new player ${n}` }), { target: { value: first } })
  fireEvent.change(screen.getByRole('textbox', { name: `Surname of new player ${n}` }), { target: { value: last } })
}
const continueBtn = () => screen.getByRole('button', { name: 'Next: openers' })

function fillBoth() {
  openXI('LDCC')
  tick('Pat Player'); tick('Alex Adams')
  pick('LDCC captain', 'Pat Player'); pick('LDCC keeper', 'Alex Adams')
  openXI('Reiger Park')
  typeNew(1, 'Dan', 'Poe'); typeNew(2, 'Eve', 'Ray')
  pick('Reiger Park captain', 'Dan Poe'); pick('Reiger Park keeper', 'Eve Ray')
}

describe('TeamSetup', () => {
  it('"Ready to score?": a row per side with counts, ours first; each opens its XI sheet', () => {
    render(<TeamSetup {...base} title="LDCC v Reiger Park" meta="Dev League" onComplete={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Ready to score?' })).toBeInTheDocument()
    expect(screen.getByText('LDCC v Reiger Park')).toBeInTheDocument()
    const rows = within(screen.getByRole('list', { name: 'Before the first ball' })).getAllByRole('listitem')
    expect(rows.map(r => r.querySelector('div > span')!.textContent)).toEqual(['LDCC XI · 0 players', 'Reiger Park XI · 0 players'])
    expect(within(row('ours')).getByText('Pick the XI')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    openXI('LDCC')
    expect(screen.getByRole('dialog', { name: 'LDCC XI' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done · 0 players' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('our row says the XI came from Select XI, with captain and keeper', () => {
    render(<TeamSetup {...base} availablePlayers={ROSTER.map((p, i) => ({ ...p, _preselected: i < 2 }))} onComplete={vi.fn()} />)
    openXI('LDCC')
    pick('LDCC captain', 'Pat Player'); pick('LDCC keeper', 'Alex Adams')
    expect(within(row('ours')).getByText('From Select XI · Pat Player (c) · Alex Adams (wk)')).toBeInTheDocument()
  })

  it('switching sheets keeps ticks, typed names and short side', () => {
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player')
    fireEvent.click(screen.getByRole('checkbox', { name: /^Short side/ }))
    openXI('Reiger Park')
    typeNew(1, 'Dan', 'Poe')
    openXI('LDCC')
    expect(screen.getByRole('checkbox', { name: 'Pat Player' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /^Short side/ })).toBeChecked()
    openXI('Reiger Park')
    expect(screen.getByDisplayValue('Dan')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Poe')).toBeInTheDocument()
  })

  it("captain and keeper list only that side's ticked players, alphabetically", () => {
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player'); tick('Alex Adams')
    const sel = screen.getByRole('combobox', { name: 'LDCC captain' }) as HTMLSelectElement
    expect(Array.from(sel.options).map(o => o.text)).toEqual(['Select…', 'Alex Adams', 'Pat Player'])
  })

  it('unticking the captain clears the captain', () => {
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player'); tick('Alex Adams')
    pick('LDCC captain', 'Pat Player')
    tick('Pat Player')
    expect(selected('LDCC captain')).toBe('Select…')
  })

  it("editing a typed captain's name clears the captain", () => {
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('Reiger Park')
    typeNew(1, 'Dan', 'Poe'); typeNew(2, 'Eve', 'Ray')
    pick('Reiger Park captain', 'Dan Poe')
    fireEvent.change(screen.getByRole('textbox', { name: 'First name of new player 1' }), { target: { value: 'Don' } })
    expect(selected('Reiger Park captain')).toBe('Select…')
  })

  it('Next: openers is disabled and says what is missing per side, and anything else missing (the toss)', () => {
    render(<TeamSetup {...base} notReady="the toss" onComplete={vi.fn()} />)
    expect(continueBtn()).toBeDisabled()
    expect(screen.getByText('LDCC: 2 more players, pick a captain, pick a keeper · Reiger Park: 2 more players, pick a captain, pick a keeper · the toss')).toBeInTheDocument()
    cleanup()
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player'); tick('Alex Adams')
    expect(screen.getByText('LDCC: pick a captain, pick a keeper · Reiger Park: 2 more players, pick a captain, pick a keeper')).toBeInTheDocument()
  })

  it('Continue sends both XIs with flags and short sides', () => {
    const onComplete = vi.fn()
    render(<TeamSetup {...base} onComplete={onComplete} />)
    fillBoth()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Short side/ })) // opposition tab: short side (2 of 2 is allowed)
    expect(continueBtn()).toBeEnabled()
    fireEvent.click(continueBtn())
    const [players, shortSides] = onComplete.mock.calls[0] as [MatchPlayer[], { home: boolean; away: boolean }]
    const home = players.filter(p => p.side === 'home')
    const away = players.filter(p => p.side === 'away')
    expect(home.map(p => [p.player_id, p.batting_position, p.is_captain, p.is_keeper])).toEqual([['pp', 1, true, false], ['aa', 2, false, true]])
    expect(away.map(p => [p.opposition_name, p.is_captain, p.is_keeper])).toEqual([['Dan Poe', true, false], ['Eve Ray', false, true]])
    expect(shortSides).toEqual({ home: false, away: true })
  })

  it('re-entering restores captain and keeper', () => {
    render(<TeamSetup {...base} initialOurIds={['pp', 'aa']}
      initialOppPicks={[{ opposition_player_id: null, firstName: 'Dan', lastName: 'Poe' }, { opposition_player_id: null, firstName: 'Eve', lastName: 'Ray' }]}
      initialFlags={{ captain: { home: 'pp', away: 'n:dan poe' }, keeper: { home: 'aa', away: 'n:eve ray' } }}
      onComplete={vi.fn()} />)
    openXI('Reiger Park')
    expect(selected('Reiger Park captain')).toBe('Dan Poe')
    openXI('LDCC')
    expect(selected('LDCC keeper')).toBe('Alex Adams')
    expect(continueBtn()).toBeEnabled()
  })

  it('a row is ticked when its side is complete', () => {
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player'); tick('Alex Adams')
    expect(within(row('ours')).getByText('pick a captain, pick a keeper')).toBeInTheDocument()
    pick('LDCC captain', 'Pat Player'); pick('LDCC keeper', 'Alex Adams')
    expect(within(row('ours')).getByText('Pat Player (c) · Alex Adams (wk)')).toBeInTheDocument()
    expect(row('ours').querySelector('[aria-hidden]')!.className).toMatch(/done/)
  })

  it('the chosen captain and keeper are marked in the list', () => {
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player'); tick('Alex Adams')
    pick('LDCC captain', 'Pat Player'); pick('LDCC keeper', 'Alex Adams')
    expect(screen.getByRole('checkbox', { name: 'Pat Player' }).closest('label')!.textContent).toContain('(C)')
    expect(screen.getByRole('checkbox', { name: 'Alex Adams' }).closest('label')!.textContent).toContain('(†)')
    expect(screen.getByRole('checkbox', { name: 'Pat Player' })).toHaveAccessibleDescription('Captain')
    pick('LDCC keeper', 'Pat Player')
    expect(screen.getByRole('checkbox', { name: 'Pat Player' })).toHaveAccessibleDescription('Captain and keeper')
  })

  it('losing write access keeps everything (no Continue, controls off) and it all comes back with access', () => {
    const { rerender } = render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player')
    openXI('Reiger Park')
    typeNew(1, 'Dan', 'Poe')
    rerender(<TeamSetup {...base} readOnly readOnlyReason="Jane S. is scoring this match." onComplete={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Next: openers' })).toBeNull()
    expect(screen.getByText('Jane S. is scoring this match.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'First name of new player 1' })).toBeDisabled()
    rerender(<TeamSetup {...base} onComplete={vi.fn()} />)
    expect(screen.getByDisplayValue('Dan')).toBeEnabled()
    openXI('LDCC')
    expect(screen.getByRole('checkbox', { name: 'Pat Player' })).toBeChecked()
    expect(continueBtn()).toBeInTheDocument()
  })

  it('a long team name never hides the count (the count is its own element)', () => {
    render(<TeamSetup {...base} oppName="Johannesburg Pirates Cricket Club" onComplete={vi.fn()} />)
    expect(within(row('opp')).getByText('0 players')).toBeInTheDocument()
    expect(within(row('opp')).getByText('Johannesburg Pirates Cricket Club XI')).toBeInTheDocument()
  })

  it('a 12th man: tick one more and choose them; not counted, not a captain/keeper option, sent as a substitute', () => {
    const onComplete = vi.fn()
    render(<TeamSetup {...base} onComplete={onComplete} />)
    openXI('LDCC')
    tick('Pat Player'); tick('Zoe Zulu'); tick('Alex Adams')
    expect(screen.getByText(/^LDCC: pick the 12th man or untick 1, pick a captain, pick a keeper/)).toBeInTheDocument()
    pick('LDCC 12th man', 'Zoe Zulu')
    expect(within(row('ours')).getByText('2 players')).toBeInTheDocument()
    const captainOptions = Array.from((screen.getByRole('combobox', { name: 'LDCC captain' }) as HTMLSelectElement).options).map(o => o.text)
    expect(captainOptions).toEqual(['Select…', 'Alex Adams', 'Pat Player'])
    expect(screen.getByRole('checkbox', { name: 'Zoe Zulu' })).toHaveAccessibleDescription('12th man')
    pick('LDCC captain', 'Pat Player'); pick('LDCC keeper', 'Alex Adams')
    openXI('Reiger Park')
    typeNew(1, 'Dan', 'Poe'); typeNew(2, 'Eve', 'Ray')
    pick('Reiger Park captain', 'Dan Poe'); pick('Reiger Park keeper', 'Eve Ray')
    fireEvent.click(continueBtn())
    const home = (onComplete.mock.calls[0][0] as MatchPlayer[]).filter(p => p.side === 'home')
    expect(home.map(p => [p.player_id, p.batting_position, !!p.is_substitute, p.is_captain, p.is_keeper])).toEqual([
      ['pp', 1, false, true, false], ['aa', 2, false, false, true], ['zz', null, true, false, false],
    ])
  })

  it('the 12th man select shows only when a side has more than its XI ticked, or one is chosen', () => {
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player'); tick('Alex Adams')
    expect(screen.queryByRole('combobox', { name: 'LDCC 12th man' })).toBeNull()
    tick('Zoe Zulu')
    expect(screen.getByRole('combobox', { name: 'LDCC 12th man' })).toBeInTheDocument()
  })

  it('choosing the captain as 12th man clears the captain', () => {
    render(<TeamSetup {...base} onComplete={vi.fn()} />)
    openXI('LDCC')
    tick('Pat Player'); tick('Alex Adams'); tick('Zoe Zulu')
    pick('LDCC captain', 'Zoe Zulu')
    pick('LDCC 12th man', 'Zoe Zulu')
    expect(selected('LDCC captain')).toBe('Select…')
  })

  it('re-entering restores the 12th man', () => {
    render(<TeamSetup {...base} initialOurIds={['pp', 'aa', 'zz']}
      initialFlags={{ captain: { home: 'pp' }, keeper: { home: 'aa' }, twelfth: { home: 'zz' } }} onComplete={vi.fn()} />)
    openXI('LDCC')
    expect(selected('LDCC 12th man')).toBe('Zoe Zulu')
    expect(within(row('ours')).getByText('Pat Player (c) · Alex Adams (wk) · 12th man Zoe Zulu')).toBeInTheDocument()
  })
})
