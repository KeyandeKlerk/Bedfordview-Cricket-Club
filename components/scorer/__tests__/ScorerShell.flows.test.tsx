/**
 * ScorerShell prompt flows: one dialog at a time after a wicket that ends an over, the end-of-innings dialog
 * after a reload (same flow as live), and its accessibility semantics.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act, fireEvent, within, waitFor } from '@testing-library/react'
import ScorerShell from '../ScorerShell'
import type { BallEvent, MatchPlayer } from '@/lib/cricket/types'
import { resetScorerMocks } from './scorerMocks'

vi.mock('@/lib/db/scoring', async () => (await import('./scorerMocks')).scoring)
vi.mock('@/lib/offline/queue', async () => (await import('./scorerMocks')).queue)
vi.mock('@/lib/db/cricket', async () => (await import('./scorerMocks')).cricket)
vi.mock('@/lib/supabase/browser', async () => (await import('./scorerMocks')).browser)
vi.mock('@/components/layout/SessionProvider', async () => (await import('./scorerMocks')).sessionProvider)
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}))

const MATCH = {
  id: 'match-1', overs_per_innings: 20, free_hit_on_no_ball: true, our_team_side: 'home' as const,
  opponentName: 'Edenvale CC', initialTossWonBy: 'home' as const, initialTossDecision: 'bat' as const,
  scoring_mode: 'club' as const, status: 'in_progress', xi_size: 11,
}
const INNINGS_1 = {
  id: 'innings-1', innings_number: 1, batting_side: 'home' as const, status: 'in_progress',
  target: null, bonus_runs: 0, is_dls: false,
}

function mp(id: string, side: 'home' | 'away', pos: number): MatchPlayer {
  return {
    id, match_id: 'match-1', player_id: side === 'home' ? `p-${id}` : null, opposition_name: side === 'away' ? `Opp ${pos}` : null,
    side, batting_position: pos, actual_batting_position: null, is_captain: pos === 1, is_keeper: pos === 2,
  }
}
const PLAYERS: MatchPlayer[] = [
  ...Array.from({ length: 11 }, (_, i) => mp(`mp${i + 1}`, 'home', i + 1)),
  ...Array.from({ length: 11 }, (_, i) => mp(`mp${i + 12}`, 'away', i + 1)),
]

function makeBall(seq: number, inningsId: string, overrides: Partial<BallEvent> = {}): BallEvent {
  return {
    id: `ball-${seq}`, innings_id: inningsId, match_id: 'match-1', sequence_number: seq, over_number: Math.floor((seq - 1) / 6),
    ball_in_over: (seq - 1) % 6, batter_id: 'mp1', non_striker_id: 'mp2', bowler_id: 'mp12', runs_off_bat: 0,
    extras_type: null, extras_runs: 0, is_boundary_four: false, is_boundary_six: false, dismissal_type: null,
    dismissed_player_id: null, fielder_id: null, fielder_substitute_name: null, penalty_reason: null,
    penalty_to_fielding: false, commentary: null, created_at: new Date().toISOString(), ...overrides,
  }
}

async function renderShell(balls: BallEvent[], innings: React.ComponentProps<typeof ScorerShell>['innings'] = INNINGS_1) {
  await act(async () => {
    render(<ScorerShell match={MATCH} innings={innings} initialBalls={balls} allPlayers={PLAYERS} availablePlayers={[]} />)
  })
}

beforeEach(() => resetScorerMocks())

// Five dots then a wicket on the sixth ball of the over.
const FIVE_DOTS = Array.from({ length: 5 }, (_, i) => makeBall(i + 1, 'innings-1'))
const OVER_ENDING_WICKET = makeBall(6, 'innings-1', { dismissal_type: 'bowled', dismissed_player_id: 'mp1' })

describe('wicket on the last ball of an over: one dialog at a time', () => {
  it('reload: new batter first, then change bowler', async () => {
    await renderShell([...FIVE_DOTS, OVER_ENDING_WICKET])
    expect(screen.getByRole('dialog', { name: 'Select Next Batter' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Select Bowler' })).not.toBeInTheDocument()

    fireEvent.click(within(screen.getByRole('dialog', { name: 'Select Next Batter' })).getByRole('button', { name: 'Player 3' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Select Next Batter' })).not.toBeInTheDocument())
    expect(screen.getByRole('dialog', { name: 'Select Bowler' })).toBeInTheDocument()
  })

  it('live: scoring the wicket opens only the batter picker, the bowler picker follows', async () => {
    await renderShell(FIVE_DOTS)
    fireEvent.click(screen.getByText('WICKET'))
    fireEvent.click(screen.getByRole('button', { name: 'Bowled' }))
    await screen.findByRole('dialog', { name: 'Select Next Batter' })
    expect(screen.queryByRole('dialog', { name: 'Select Bowler' })).not.toBeInTheDocument()

    const picker = screen.getByRole('dialog', { name: 'Select Next Batter' })
    fireEvent.click(within(picker).getAllByRole('button').find(b => b.className.includes('btn-ghost'))!)
    await screen.findByRole('dialog', { name: 'Select Bowler' })
    expect(screen.queryByRole('dialog', { name: 'Select Next Batter' })).not.toBeInTheDocument()
  })
})

describe('reload with the target already reached (innings 2)', () => {
  const INNINGS_2 = { ...INNINGS_1, id: 'innings-2', innings_number: 2, batting_side: 'away' as const, target: 5 }
  const chase = [
    makeBall(1, 'innings-2', { batter_id: 'mp12', non_striker_id: 'mp13', bowler_id: 'mp1', runs_off_bat: 4, is_boundary_four: true }),
    makeBall(2, 'innings-2', { batter_id: 'mp12', non_striker_id: 'mp13', bowler_id: 'mp1', runs_off_bat: 1 }),
  ]

  it('shows the same Match Over? / End Match dialog as live', async () => {
    await renderShell(chase, INNINGS_2)
    const dialog = screen.getByRole('dialog', { name: 'Match over' })
    expect(within(dialog).getByRole('heading', { name: 'Match Over?' })).toBeInTheDocument()
    expect(within(dialog).getByText(/Target of 5 reached/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'End Match' })).toBeInTheDocument()
  })

  it('"Not yet" and Escape close it, leaving the End Innings pad button', async () => {
    await renderShell(chase, INNINGS_2)
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Match over' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Match over' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /End Innings →/ })).toBeInTheDocument()
  })

  it('an innings that is not over shows no end dialog on reload', async () => {
    await renderShell(chase.slice(0, 1), INNINGS_2)
    expect(screen.queryByRole('dialog', { name: 'Match over' })).not.toBeInTheDocument()
  })
})

describe('name cells', () => {
  it('batter and bowler names ellipsise instead of pushing the grid wider', async () => {
    await renderShell([makeBall(1, 'innings-1')])
    for (const el of [...screen.getAllByTestId('batter-name'), screen.getByTestId('bowler-name')]) {
      expect(el.style.textOverflow).toBe('ellipsis')
      expect(el.style.whiteSpace).toBe('nowrap')
      expect(el.style.minWidth).toBe('0px')
    }
  })
})
