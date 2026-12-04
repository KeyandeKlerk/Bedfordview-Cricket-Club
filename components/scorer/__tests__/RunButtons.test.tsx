import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RunButtons, { DEBOUNCE_MS } from '../RunButtons'

describe('RunButtons', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('keys are labelled 0 Dot … 6 Six and keep the 400ms debounce', () => {
    const onRun = vi.fn()
    render(<RunButtons onRun={onRun} />)
    for (const n of ['0 Dot', '1 Single', '2 Two', '3 Three', '4 Four', '6 Six']) expect(screen.getByRole('button', { name: n })).toBeTruthy()
    const one = screen.getByRole('button', { name: '1 Single' })
    const four = screen.getByRole('button', { name: '4 Four' })

    fireEvent.click(one)
    expect(onRun).toHaveBeenCalledTimes(1)
    expect(one).toHaveAttribute('data-ack', 'tapped')
    expect(four).toHaveAttribute('data-ack', 'cooling')

    fireEvent.click(four) // inside the window: dropped, but the dimmed state explains why
    expect(onRun).toHaveBeenCalledTimes(1)

    act(() => { vi.advanceTimersByTime(DEBOUNCE_MS) })
    expect(one).not.toHaveAttribute('data-ack')
    expect(four).not.toHaveAttribute('data-ack')

    fireEvent.click(four)
    expect(onRun).toHaveBeenLastCalledWith(4, true, false)
    act(() => { vi.advanceTimersByTime(DEBOUNCE_MS) })
    fireEvent.click(screen.getByRole('button', { name: '6 Six' }))
    expect(onRun).toHaveBeenLastCalledWith(6, false, true)
  })

  it('undo and wicket fill the right column', () => {
    render(<RunButtons onRun={vi.fn()} undo={<button>Undo</button>} wicket={<button>WICKET</button>} />)
    const [top, bottom] = screen.getAllByRole('group')
    expect(within(top).getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent))
      .toEqual(['0 Dot', '1 Single', '2 Two', 'Undo'])
    expect(within(bottom).getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent))
      .toEqual(['3 Three', '4 Four', '6 Six', 'WICKET'])
  })
})
