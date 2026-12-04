import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import RunsPickerSheet from '../RunsPickerSheet'

describe('RunsPickerSheet', () => {
  it('Escape closes', () => {
    const onClose = vi.fn()
    render(<RunsPickerSheet onPick={() => {}} onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'More runs' }), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
  it('6 (all run) picks 6; 5 and 7 pick themselves', () => {
    const onPick = vi.fn()
    render(<RunsPickerSheet onPick={onPick} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '6 (all run)' }))
    expect(onPick).toHaveBeenLastCalledWith(6)
    fireEvent.click(screen.getByRole('button', { name: '5' }))
    expect(onPick).toHaveBeenLastCalledWith(5)
    fireEvent.click(screen.getByRole('button', { name: '7' }))
    expect(onPick).toHaveBeenLastCalledWith(7)
  })
})
