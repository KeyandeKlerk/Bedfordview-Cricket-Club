import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import PlayerSelectModal from '../PlayerSelectModal'
import type { MatchPlayer } from '@/lib/cricket/types'

const mp = (id: string) => ({ id, side: 'away', is_captain: false, is_keeper: false }) as MatchPlayer
const NAMES: Record<string, string> = { z: 'Zed Ali', c: 'Cal Moe', b: 'Bea Fox', a: 'Ann Lee' }
const PLAYERS = ['z', 'c', 'b', 'a'].map(mp)
const base = {
  purpose: 'change_bowler' as const, players: PLAYERS, playerName: (id: string) => NAMES[id],
  confirmLabel: (n: string) => `${n} to bowl`, onClose: vi.fn(),
}
const rowNames = () => within(screen.getByRole('list')).getAllByRole('button').map(b => screen.getByText(NAMES[b.dataset.id!]).textContent)

describe('PlayerSelectModal', () => {
  it('preselected first, the rest alphabetical', () => {
    render(<PlayerSelectModal {...base} onSelect={vi.fn()} preselectedId="c" />)
    expect(rowNames()).toEqual(['Cal Moe', 'Ann Lee', 'Bea Fox', 'Zed Ali'])
    expect(screen.getByRole('button', { name: 'Cal Moe' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Cal Moe to bowl' })).toBeEnabled()
  })

  it('confirm is disabled until a pick, then calls onSelect', () => {
    const onSelect = vi.fn()
    render(<PlayerSelectModal {...base} onSelect={onSelect} />)
    expect(rowNames()).toEqual(['Ann Lee', 'Bea Fox', 'Cal Moe', 'Zed Ali'])
    expect(screen.getByRole('button', { name: 'Choose a player' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Bea Fox' }))
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Bea Fox to bowl' }))
    expect(onSelect).toHaveBeenCalledWith('b')
  })

  it('blocked rows show their reason and cannot be picked', () => {
    const onSelect = vi.fn()
    render(<PlayerSelectModal {...base} onSelect={onSelect} blocked={{ a: 'Bowled their 4 overs' }} previousBowlerId="z" />)
    const ann = screen.getByRole('button', { name: 'Ann Lee' })
    expect(ann).toBeDisabled()
    expect(ann).toHaveAccessibleDescription('Bowled their 4 overs')
    expect(screen.getByRole('button', { name: 'Zed Ali' })).toHaveAccessibleDescription('Can’t bowl consecutive overs')
    fireEvent.click(ann)
    expect(screen.getByRole('button', { name: 'Choose a player' })).toBeDisabled()
  })

  it('a blocked player is never preselected', () => {
    render(<PlayerSelectModal {...base} onSelect={vi.fn()} preselectedId="a" blocked={{ a: 'Bowled their 4 overs' }} />)
    expect(screen.getByRole('button', { name: 'Ann Lee' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Choose a player' })).toBeDisabled()
  })

  it('rows show their details and the subtitle shows', () => {
    render(<PlayerSelectModal {...base} onSelect={vi.fn()} subtitle="Next in the order first" details={{ c: '2-0-14-1 · 2 left' }} />)
    expect(screen.getByText('Next in the order first')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cal Moe' })).toHaveAccessibleDescription('2-0-14-1 · 2 left')
  })
})
