import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ScoringPad from '../ScoringPad'

function setup(extra: Partial<React.ComponentProps<typeof ScoringPad>> = {}) {
  const h = { onRun: vi.fn(), onWicket: vi.fn(), onExtra: vi.fn(), onOptions: vi.fn(), onScorecard: vi.fn(), onEditBall: vi.fn() }
  render(<ScoringPad {...h} undo={<button>Undo</button>} disabled={false} wicketDisabled={false} {...extra} />)
  return h
}

describe('ScoringPad', () => {
  it('shows 0-4 and 6 but no 5 in the grid', () => {
    setup()
    for (const n of ['0 Dot', '1 Single', '2 Two', '3 Three', '4 Four', '6 Six']) expect(screen.getByRole('button', { name: n })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^5 / })).toBeNull()
  })
  it('extras row has Wide, No ball, Bye, Leg bye, 5+', () => {
    setup()
    const row = screen.getByRole('group', { name: 'Extras' })
    expect(within(row).getAllByRole('button').map(b => b.textContent)).toEqual(['Wide', 'No ball', 'Bye', 'Leg bye', '5+'])
  })
  it('bottom row: Scorecard, Edit ball, Match options call their handlers', () => {
    const h = setup()
    const row = screen.getByRole('group', { name: 'More' })
    expect(within(row).getAllByRole('button').map(b => b.textContent)).toEqual(['Scorecard', 'Edit ball', '⚙Match options'])
    fireEvent.click(screen.getByRole('button', { name: 'Scorecard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit ball' }))
    fireEvent.click(screen.getByRole('button', { name: '⚙ Match options' }))
    expect(h.onScorecard).toHaveBeenCalled()
    expect(h.onEditBall).toHaveBeenCalled()
    expect(h.onOptions).toHaveBeenCalled()
  })
  it('Edit ball is disabled by editDisabled; Scorecard never is', () => {
    setup({ editDisabled: true, disabled: true, wicketDisabled: true, optionsDisabled: true })
    expect(screen.getByRole('button', { name: 'Edit ball' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Scorecard' })).toBeEnabled()
  })
  it('undo sits on the pad', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
  })
  it('wicket and options call their handlers; Penalty lives in Match options, not on the pad', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: /WICKET/ }))
    fireEvent.click(screen.getByRole('button', { name: '⚙ Match options' }))
    expect(h.onWicket).toHaveBeenCalled()
    expect(h.onOptions).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Penalty/ })).toBeNull()
  })
  it('5+ opens More runs and picking 7 records 7 off the bat, no boundary', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: '5+' }))
    expect(screen.getByRole('dialog', { name: 'More runs' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '7' }))
    expect(h.onRun).toHaveBeenCalledWith(7, false, false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('a prompt replaces runs and extras but not the bottom row', () => {
    setup({ prompt: <button>Choose bowler</button> })
    expect(screen.getByRole('button', { name: 'Choose bowler' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '1 Single' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Wide' })).toBeNull()
    expect(screen.queryByRole('button', { name: '5+' })).toBeNull()
    expect(screen.getByRole('button', { name: '⚙ Match options' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Scorecard' })).toBeEnabled()
  })
  it('with recording off, 5+ is disabled but Match options stays enabled', () => {
    setup({ disabled: true, wicketDisabled: true })
    expect(screen.getByRole('button', { name: '5+' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '⚙ Match options' })).toBeEnabled()
  })
  it('Match options is disabled only by optionsDisabled (no write access)', () => {
    setup({ optionsDisabled: true })
    expect(screen.getByRole('button', { name: '⚙ Match options' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '5+' })).toBeEnabled()
  })
})
