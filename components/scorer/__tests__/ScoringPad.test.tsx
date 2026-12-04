import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ScoringPad from '../ScoringPad'

function setup(extra: Partial<React.ComponentProps<typeof ScoringPad>> = {}) {
  const h = { onRun: vi.fn(), onWicket: vi.fn(), onExtra: vi.fn(), onPenalty: vi.fn(), onOptions: vi.fn() }
  render(<ScoringPad {...h} disabled={false} wicketDisabled={false} {...extra} />)
  return h
}

describe('ScoringPad', () => {
  it('shows 0-4 and 6 but no 5 in the grid', () => {
    setup()
    for (const n of ['0', '1', '2', '3', '4', '6']) expect(screen.getByRole('button', { name: n })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '5' })).toBeNull()
  })
  it('wicket, penalty and options call their handlers', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: /WICKET/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Penalty' }))
    fireEvent.click(screen.getByRole('button', { name: '⚙ Match options' }))
    expect(h.onWicket).toHaveBeenCalled()
    expect(h.onPenalty).toHaveBeenCalled()
    expect(h.onOptions).toHaveBeenCalled()
  })
  it('5+ opens More runs and picking 7 records 7 off the bat, no boundary', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: '5+' }))
    expect(screen.getByRole('dialog', { name: 'More runs' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '7' }))
    expect(h.onRun).toHaveBeenCalledWith(7, false, false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('a prompt replaces the grid and extras but keeps the bottom row', () => {
    setup({ prompt: <button>Choose bowler</button> })
    expect(screen.getByRole('button', { name: 'Choose bowler' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '1' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Wide' })).toBeNull()
    expect(screen.getByRole('button', { name: '⚙ Match options' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Penalty' })).toBeTruthy()
  })
  it('with a prompt and recording off, 5+ and Penalty are disabled but Match options stays enabled', () => {
    setup({ prompt: <button>Choose bowler</button>, disabled: true, wicketDisabled: true })
    expect(screen.getByRole('button', { name: '5+' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Penalty' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '⚙ Match options' })).toBeEnabled()
  })
  it('Match options is disabled only by optionsDisabled (no write access)', () => {
    setup({ optionsDisabled: true })
    expect(screen.getByRole('button', { name: '⚙ Match options' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '5+' })).toBeEnabled()
  })
})
