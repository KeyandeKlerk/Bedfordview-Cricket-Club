import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RunButtons, { DEBOUNCE_MS } from '../RunButtons'

describe('RunButtons debounce', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('accepts one tap per window and shows it: tapped button highlighted, others dimmed, then cleared', () => {
    const onRun = vi.fn()
    render(<RunButtons onRun={onRun} />)
    const one = screen.getByRole('button', { name: '1' })
    const four = screen.getByRole('button', { name: '4' })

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
  })
})
