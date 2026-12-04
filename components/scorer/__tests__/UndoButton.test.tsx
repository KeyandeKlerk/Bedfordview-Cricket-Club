import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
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

  it('going offline while confirming cancels the confirm; reconnecting does not bring it back', () => {
    const { rerender } = render(<UndoButton {...base} lastBall={ball()} variant="compact" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    expect(screen.getByText(/Undo the 4\?/)).toBeTruthy()
    rerender(<UndoButton {...base} lastBall={ball()} variant="compact" disabledReason="Offline" />)
    expect(screen.queryByText(/Undo the 4\?/)).toBeNull()
    rerender(<UndoButton {...base} lastBall={ball()} variant="compact" />)
    expect(screen.queryByText(/Undo the 4\?/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Undo last ball' })).toBeTruthy()
  })

  it('full variant: going offline while confirming cancels the confirm', () => {
    const { rerender } = render(<UndoButton {...base} lastBall={ball()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    expect(screen.getByRole('button', { name: 'Confirm Undo' })).toBeTruthy()
    rerender(<UndoButton {...base} lastBall={ball()} disabledReason="Offline" />)
    rerender(<UndoButton {...base} lastBall={ball()} />)
    expect(screen.queryByRole('button', { name: 'Confirm Undo' })).toBeNull()
  })

  it('tapping with a disabledReason shows the reason as text and does not open the confirm', () => {
    const onUndo = vi.fn()
    render(<UndoButton {...base} onUndo={onUndo} lastBall={ball()} variant="compact" disabledReason="Offline" />)
    const b = screen.getByRole('button', { name: 'Undo last ball' }) as HTMLButtonElement
    expect(b.title).toBe('Offline')
    expect(b.getAttribute('aria-disabled')).toBe('true')
    expect(b.disabled).toBe(false)
    fireEvent.click(b)
    expect(screen.getByText('Offline')).toBeTruthy()
    expect(screen.queryByText(/Undo the 4\?/)).toBeNull()
    expect(onUndo).not.toHaveBeenCalled()
  })

  it('reason text auto-hides', () => {
    vi.useFakeTimers()
    render(<UndoButton {...base} lastBall={ball()} variant="compact" disabledReason="Offline" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    expect(screen.getByText('Offline')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(3100) })
    expect(screen.queryByText('Offline')).toBeNull()
    vi.useRealTimers()
  })

  it('plain disabled (no reason) is a real disabled button', () => {
    render(<UndoButton {...base} lastBall={ball()} variant="compact" disabled />)
    expect((screen.getByRole('button', { name: 'Undo last ball' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('Yes, undo does nothing if disabled flips on while confirming', () => {
    const onUndo = vi.fn()
    const { rerender } = render(<UndoButton {...base} onUndo={onUndo} lastBall={ball()} variant="compact" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    rerender(<UndoButton {...base} onUndo={onUndo} lastBall={ball()} variant="compact" disabled />)
    fireEvent.click(screen.getByRole('button', { name: 'Yes, undo' }))
    expect(onUndo).not.toHaveBeenCalled()
  })

  it('focus goes to Keep on open and back to the pill on close', () => {
    render(<UndoButton {...base} lastBall={ball()} variant="compact" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Undo last ball' }))
  })
})

describe('UndoButton key (pad)', () => {
  it('is a disabled key when there is no ball yet, so the pad keeps its shape', () => {
    render(<UndoButton {...base} lastBall={null} variant="key" />)
    expect(screen.getByRole('button', { name: 'Undo last ball' })).toBeDisabled()
  })

  it('keeps the inline confirm: asks first, undoes only on Yes, undo', () => {
    const onUndo = vi.fn()
    render(<UndoButton {...base} onUndo={onUndo} lastBall={ball()} variant="key" />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }))
    expect(onUndo).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'Confirm undo' })).toHaveTextContent('Undo the 4?')
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, undo' }))
    expect(onUndo).toHaveBeenCalledWith('b1')
  })
})
