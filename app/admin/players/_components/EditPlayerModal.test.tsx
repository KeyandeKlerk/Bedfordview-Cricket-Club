import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { EditPlayerModal } from './EditPlayerModal'
import type { PlayersState } from '../_lib/usePlayersAdmin'

function state(closeModal: () => void) {
  return {
    readOnly: false, editPlayer: { first_name: 'Sam' }, form: { first_name: 'Sam', last_name: 'Lee' },
    setForm: vi.fn(), saving: false, formError: '', closeModal, handleSave: vi.fn(), isNew: false,
  } as unknown as PlayersState
}

describe('EditPlayerModal accessibility', () => {
  it('is a modal dialog whose fields are reachable by label, and Escape closes it', () => {
    const close = vi.fn()
    render(<EditPlayerModal pa={state(close)} />)
    const dialog = screen.getByRole('dialog', { name: 'Edit player' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect((screen.getByLabelText('First Name *') as HTMLInputElement).value).toBe('Sam')
    expect((screen.getByLabelText('Last Name *') as HTMLInputElement).value).toBe('Lee')
    expect(screen.getByLabelText('Batting Style').tagName).toBe('SELECT')
    expect(screen.getByLabelText('Bowling Style').tagName).toBe('SELECT')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(close).toHaveBeenCalled()
  })
})
