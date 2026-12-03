import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import UndoButton from '../UndoButton'
import type { BallEvent } from '@/lib/cricket/types'

const ball = (over: Partial<BallEvent> = {}) =>
  ({ id: 'b1', runs_off_bat: 4, extras_runs: 0, extras_type: null, dismissal_type: null, is_boundary_four: true, is_boundary_six: false, ...over }) as unknown as BallEvent

const base = { playerName: () => 'x', onUndo: () => {} }

describe('UndoButton compact', () => {
  it('asks first, undoes only on Yes, undo', () => {
    const onUndo = vi.fn()
    render(<UndoButton {...base} onUndo={onUndo} lastBall={ball()} variant="compact" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    expect(onUndo).not.toHaveBeenCalled()
    expect(screen.getByText(/Undo the 4\?/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, undo' }))
    expect(onUndo).toHaveBeenCalledWith('b1')
  })

  it('Keep hides the confirm', () => {
    render(<UndoButton {...base} lastBall={ball()} variant="compact" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.queryByText(/Undo the 4\?/)).toBeNull()
  })

  it('resets the confirm when the last ball changes', () => {
    const { rerender } = render(<UndoButton {...base} lastBall={ball()} variant="compact" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    rerender(<UndoButton {...base} lastBall={ball({ id: 'b2' })} variant="compact" />)
    expect(screen.queryByText(/Undo the 4\?/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Undo last ball' })).toBeTruthy()
  })

  it('shows the disabled reason and does not open the confirm', () => {
    render(<UndoButton {...base} lastBall={ball()} variant="compact" disabled disabledReason="Offline" />)
    const b = screen.getByRole('button', { name: 'Undo last ball' }) as HTMLButtonElement
    expect(b.title).toBe('Offline')
    fireEvent.click(b)
    expect(screen.queryByText(/Undo the 4\?/)).toBeNull()
  })
})
