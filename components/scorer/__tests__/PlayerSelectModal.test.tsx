import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import PlayerSelectModal from '../PlayerSelectModal'
import type { MatchPlayer } from '@/lib/cricket/types'

const mp = (id: string) => ({ id, side: 'away', is_captain: false, is_keeper: false }) as MatchPlayer
const NAMES: Record<string, string> = { z: 'Zed Ali', c: 'Cal Moe', b: 'Bea Fox', a: 'Ann Lee' }
const PLAYERS = ['z', 'c', 'b', 'a'].map(mp)
const base = { purpose: 'change_bowler' as const, players: PLAYERS, playerName: (id: string) => NAMES[id], onClose: vi.fn() }
const rowNames = () => within(screen.getByRole('list')).getAllByRole('button').map(b => screen.getByText(NAMES[b.dataset.id!]).textContent)

describe('PlayerSelectModal', () => {
  it('the suggested pick first and marked, the rest alphabetical', () => {
    render(<PlayerSelectModal {...base} onSelect={vi.fn()} preselectedId="c" />)
    expect(rowNames()).toEqual(['Cal Moe', 'Ann Lee', 'Bea Fox', 'Zed Ali'])
    expect(screen.getByRole('button', { name: 'Cal Moe' })).toHaveAttribute('data-suggested', 'true')
    expect(screen.getByRole('button', { name: 'Cal Moe' })).toHaveAccessibleDescription('Suggested')
  })

  it('one tap picks and closes; there is no confirm step', () => {
    const onSelect = vi.fn(); const onClose = vi.fn()
    render(<PlayerSelectModal {...base} onSelect={onSelect} onClose={onClose} />)
    expect(rowNames()).toEqual(['Ann Lee', 'Bea Fox', 'Cal Moe', 'Zed Ali'])
    fireEvent.click(screen.getByRole('button', { name: 'Bea Fox' }))
    expect(onSelect).toHaveBeenCalledWith('b')
    expect(onClose).toHaveBeenCalled()
  })

  it('blocked rows show their reason and cannot be picked', () => {
    const onSelect = vi.fn()
    render(<PlayerSelectModal {...base} onSelect={onSelect} blocked={{ a: 'Bowled their 4 overs' }} previousBowlerId="z" />)
    const ann = screen.getByRole('button', { name: 'Ann Lee' })
    expect(ann).toBeDisabled()
    expect(ann).toHaveAccessibleDescription('Bowled their 4 overs')
    expect(screen.getByRole('button', { name: 'Zed Ali' })).toHaveAccessibleDescription('Bowled the last over')
    fireEvent.click(ann)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('a blocked player is never suggested', () => {
    render(<PlayerSelectModal {...base} onSelect={vi.fn()} preselectedId="a" blocked={{ a: 'Bowled their 4 overs' }} />)
    expect(screen.getByRole('button', { name: 'Ann Lee' })).not.toHaveAttribute('data-suggested')
  })

  it('title, subtitle and row details; the next batter cannot be cancelled', () => {
    const { rerender } = render(<PlayerSelectModal {...base} onSelect={vi.fn()} title="Over 3 done · who bowls next?" subtitle="24/1 · last over 4 · 1" details={{ c: '2-0-14-1 · 2 left' }} />)
    expect(screen.getByRole('dialog', { name: 'Over 3 done · who bowls next?' })).toBeInTheDocument()
    expect(screen.getByText('24/1 · last over 4 · 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cal Moe' })).toHaveAccessibleDescription('2-0-14-1 · 2 left')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    rerender(<PlayerSelectModal {...base} purpose="new_batter" onSelect={vi.fn()} cancellable={false} />)
    expect(screen.getByRole('dialog', { name: 'Next batter' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
  })
})
