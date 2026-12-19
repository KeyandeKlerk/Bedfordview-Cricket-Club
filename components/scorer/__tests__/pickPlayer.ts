import { fireEvent, within } from '@testing-library/react'

/** In a PlayerSelectModal: one tap on the row (by name, else the suggested row, else the first that can be picked). */
export function pickPlayer(dialog: HTMLElement, name?: string): void {
  const rows = within(dialog).getAllByRole('listitem').map(li => li.querySelector('button')!)
  const row = name
    ? rows.find(b => document.getElementById(b.getAttribute('aria-labelledby')!)?.textContent === name)
    : rows.find(b => b.dataset.suggested === 'true' && !b.disabled) ?? rows.find(b => !b.disabled)
  if (!row) throw new Error(`pickPlayer: no row ${name ?? '(enabled)'}`)
  if (row.disabled) throw new Error(`pickPlayer: ${name} cannot be picked`)
  fireEvent.click(row)
}

/** Take the suggested pick (one tap on its row). */
export function confirmPick(dialog: HTMLElement): void {
  pickPlayer(dialog)
}
