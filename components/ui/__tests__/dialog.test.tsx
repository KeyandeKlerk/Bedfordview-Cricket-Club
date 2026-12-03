import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import DialogFrame from '../DialogFrame'
import { useConfirm } from '../ConfirmDialog'

function Host({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <DialogFrame label="Test dialog" onClose={() => { onClose(); setOpen(false) }}>
          <button>First</button>
          <button>Last</button>
        </DialogFrame>
      )}
    </>
  )
}

describe('DialogFrame', () => {
  it('is a labelled modal that takes focus, traps Tab, closes on Escape and returns focus', () => {
    const onClose = vi.fn()
    render(<Host onClose={onClose} />)
    const opener = screen.getByRole('button', { name: 'Open' })
    opener.focus()
    fireEvent.click(opener)

    const dialog = screen.getByRole('dialog', { name: 'Test dialog' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(document.activeElement).toBe(dialog)

    const last = screen.getByRole('button', { name: 'Last' })
    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }))
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)

    fireEvent.keyDown(last, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})

function ConfirmHost({ onResult }: { onResult: (ok: boolean) => void }) {
  const [dialog, confirm] = useConfirm()
  return (
    <>
      <button onClick={async () => onResult(await confirm({ message: 'Delete it?', confirmLabel: 'Delete', danger: true }))}>Ask</button>
      {dialog}
    </>
  )
}

describe('useConfirm', () => {
  it('resolves true on confirm and false on cancel or Escape', async () => {
    const onResult = vi.fn()
    render(<ConfirmHost onResult={onResult} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    expect(screen.getByRole('alertdialog', { name: 'Delete it?' })).toBeInTheDocument()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Delete' })) })
    expect(onResult).toHaveBeenLastCalledWith(true)

    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })) })
    expect(onResult).toHaveBeenLastCalledWith(false)

    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    await act(async () => { fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' }) })
    expect(onResult).toHaveBeenLastCalledWith(false)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
