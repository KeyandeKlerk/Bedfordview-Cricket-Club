import { fireEvent, within } from '@testing-library/react'

/** In a PlayerSelectModal: tap the row (by name, or the first one that can be picked) and then the confirm button. */
export function pickPlayer(dialog: HTMLElement, name?: string): void {
  const rows = within(dialog).getAllByRole('listitem').map(li => li.querySelector('button')!)
  const row = name
    ? rows.find(b => document.getElementById(b.getAttribute('aria-labelledby')!)?.textContent === name)
    : rows.find(b => !b.disabled)
  if (!row) throw new Error(`pickPlayer: no row ${name ?? '(enabled)'}`)
  fireEvent.click(row)
  confirmPick(dialog)
}

/** Confirm the current pick (the preselected one, if nothing was tapped). */
export function confirmPick(dialog: HTMLElement): void {
  const confirm = within(dialog).getAllByRole('button').find(b => b.classList.contains('btn-primary'))
  if (!confirm || (confirm as HTMLButtonElement).disabled) throw new Error('pickPlayer: confirm unavailable')
  fireEvent.click(confirm)
}
