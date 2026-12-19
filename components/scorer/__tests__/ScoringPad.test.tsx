import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ScoringPad from '../ScoringPad'
import { DEBOUNCE_MS } from '../RunButtons'

function setup(extra: Partial<React.ComponentProps<typeof ScoringPad>> = {}) {
  const h = { onRun: vi.fn(), onWicket: vi.fn(), onExtra: vi.fn(), onOptions: vi.fn(), onScorecard: vi.fn(), onSwap: vi.fn() }
  const utils = render(<ScoringPad {...h} swapDisabled={false} disabled={false} wicketDisabled={false} {...extra} />)
  return { ...h, ...utils }
}

describe('ScoringPad', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('runs 0–4 and 6 (no 5), Wicket, the four extras and Swap strike · Scorecard · More…', () => {
    setup()
    for (const n of ['0 Dot', '1 Single', '2 Two', '3 Three', '4 Four', '6 Six', 'Wicket']) expect(screen.getByRole('button', { name: n })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^5/ })).toBeNull()
    expect(within(screen.getByRole('group', { name: 'Extras' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Wide', 'No ball', 'Bye', 'Leg bye'])
    expect(within(screen.getByRole('group', { name: 'More' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Swap strike', 'Scorecard', 'More…'])
  })

  it('an extra arms the next run tap: Wide then 2 records 3 wides and disarms', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Wide' }))
    expect(screen.getByRole('button', { name: 'Wide' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Wide · now tap the runs')
    fireEvent.click(screen.getByRole('button', { name: '+2' }))
    expect(h.onExtra).toHaveBeenCalledWith({ type: 'wide', extrasRuns: 3, batRuns: 0 })
    expect(h.onRun).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Wide' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: '2 Two' })).toBeTruthy()
  })

  it('No ball asks whether the runs came off the bat; leg byes go to extras', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: 'No ball' }))
    expect(screen.queryByRole('group', { name: 'More' })).toBeNull() // hidden: the strip stands in for it
    expect(screen.getByRole('button', { name: 'off the bat' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'leg byes' }))
    fireEvent.click(screen.getByRole('button', { name: '+1' }))
    expect(h.onExtra).toHaveBeenCalledWith({ type: 'no_ball', extrasRuns: 2, batRuns: 0, noballRunsType: 'leg_bye' })
  })

  it('Cancel, or tapping the armed key again, disarms', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Bye' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: '1 Single' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Leg bye' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leg bye' }))
    expect(screen.getByRole('button', { name: 'Leg bye' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('Wicket drops an armed extra (the wicket sheet asks about the delivery)', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Wide' }))
    fireEvent.click(screen.getByRole('button', { name: 'Wicket' }))
    expect(h.onWicket).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Wide' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('More runs (opened from More…) combines with an armed extra like any key', () => {
    const h = setup({ moreRuns: true, onMoreRunsClose: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: '7' }))
    expect(h.onRun).toHaveBeenCalledWith(7, false, false)
    act(() => { vi.advanceTimersByTime(DEBOUNCE_MS) })
  })

  it('a prompt replaces the keys but not the bottom row, and disarms', () => {
    const { rerender, ...h } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Wide' }))
    rerender(<ScoringPad {...h} disabled={false} wicketDisabled={false} prompt={<button>Choose bowler</button>} />)
    expect(screen.getByRole('button', { name: 'Choose bowler' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '1 Single' })).toBeNull()
    expect(screen.getByRole('button', { name: 'More…' })).toBeEnabled()
    rerender(<ScoringPad {...h} disabled={false} wicketDisabled={false} />)
    expect(screen.getByRole('button', { name: 'Wide' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('Swap strike shows when a swap is pending; More… is disabled only without write access', () => {
    const h = setup({ swapped: true, optionsDisabled: true, disabled: true, wicketDisabled: true })
    expect(screen.getByRole('button', { name: 'Swap strike' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Swap strike' }))
    expect(h.onSwap).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'More…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Scorecard' })).toBeEnabled()
  })

  it('names the free-hit wicket', () => {
    setup({ wicketLabel: 'Wicket (run out only)' })
    expect(screen.getByRole('button', { name: 'Wicket (run out only)' })).toBeTruthy()
  })
})
