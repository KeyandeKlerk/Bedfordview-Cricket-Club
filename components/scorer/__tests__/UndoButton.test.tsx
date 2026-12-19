import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import UndoButton from '../UndoButton'
import type { BallEvent } from '@/lib/cricket/types'

const ball = (o: Partial<BallEvent> = {}) => ({ id: 'b1', runs_off_bat: 4, extras_runs: 0, extras_type: null, dismissal_type: null, ...o }) as BallEvent

describe('UndoButton', () => {
  it('names what it undoes and undoes at once, without a confirm', () => {
    const onUndo = vi.fn()
    render(<UndoButton variant="bar" lastBall={ball()} onUndo={onUndo} />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo 4 runs' }))
    expect(onUndo).toHaveBeenCalledWith('b1')
  })

  it('labels wides and wickets', () => {
    const { rerender } = render(<UndoButton variant="bar" lastBall={ball({ runs_off_bat: 0, extras_type: 'wide', extras_runs: 1 })} onUndo={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Undo wide' })).toBeTruthy()
    rerender(<UndoButton variant="bar" lastBall={ball({ dismissal_type: 'bowled' })} onUndo={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Undo wicket' })).toBeTruthy()
  })

  it('is a disabled "Undo" in the bar before the first ball, and absent in a picker', () => {
    const { rerender } = render(<UndoButton variant="bar" lastBall={null} onUndo={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
    rerender(<UndoButton lastBall={null} onUndo={vi.fn()} />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('while unavailable (offline) a tap shows why and undoes nothing', () => {
    const onUndo = vi.fn()
    render(<UndoButton variant="bar" lastBall={ball()} onUndo={onUndo} disabledReason="Needs a connection" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo 4 runs' }))
    expect(onUndo).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Needs a connection')
  })

  it('does nothing while disabled (a ball is saving)', () => {
    const onUndo = vi.fn()
    render(<UndoButton variant="bar" lastBall={ball()} onUndo={onUndo} disabled />)
    expect(screen.getByRole('button', { name: 'Undo 4 runs' })).toBeDisabled()
  })
})
