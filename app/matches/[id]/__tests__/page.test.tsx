import { describe, it, expect, vi, beforeEach } from 'vitest'
import { wordsFor } from '@/lib/wording'
import { render, screen, act } from '@testing-library/react'

const m = vi.hoisted(() => ({
  getMatch: vi.fn(),
  getScorecard: vi.fn(),
  getAllMatchBalls: vi.fn(),
  getInningsStates: vi.fn(async () => [] as unknown[]),
}))

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'match-1' }) }))
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))
vi.mock('@/lib/db/cricket', () => ({
  getMatch: m.getMatch,
  getScorecard: m.getScorecard,
  getAllMatchBalls: m.getAllMatchBalls,
  getInningsStates: m.getInningsStates,
  subscribeMatch: () => () => undefined,
}))
vi.mock('@/components/layout/SessionProvider', () => ({ useWords: () => wordsFor('club'), useModules: () => null, useClub: () => ({ name: 'Test CC', shortName: 'TCC' }) }))
vi.mock('@/components/share/MatchShare', () => ({ default: () => null }))

import PublicMatchPage from '../_components/LiveMatchView'

function ball(seq: number, inningsId: string, runs: number) {
  return {
    id: `b${seq}`, innings_id: inningsId, match_id: 'match-1', sequence_number: seq, over_number: 0, ball_in_over: seq - 1,
    batter_id: 'p1', non_striker_id: 'p2', bowler_id: 'p3', runs_off_bat: runs, extras_type: null, extras_runs: 0,
    is_boundary_four: runs === 4, is_boundary_six: false, dismissal_type: null, dismissed_player_id: null,
    fielder_id: null, fielder2_id: null, created_at: '',
  }
}

const INNINGS_1 = { id: 'i1', match_id: 'match-1', innings_number: 1, batting_side: 'home', status: 'completed', target: null, bonus_runs: 0, is_dls: false }
const INNINGS_2 = { id: 'i2', match_id: 'match-1', innings_number: 2, batting_side: 'away', status: 'pending', target: 9, bonus_runs: 0, is_dls: false }

function setup(status: string, innings: unknown[], ballsByInnings: Record<string, unknown[]>) {
  m.getMatch.mockResolvedValue({ id: 'match-1', status, overs_per_innings: 20, our_team_side: 'home', opponent: { canonical_name: 'Edenvale CC' }, team: { name: 'First XI' }, competition: { name: 'Premier League' } })
  m.getScorecard.mockResolvedValue({ innings, batting: [], bowling: [], players: [] })
  m.getAllMatchBalls.mockImplementation(async (_db: unknown, _id: string, inningsId: string) => ballsByInnings[inningsId] ?? [])
}

async function renderPage() {
  await act(async () => { render(<PublicMatchPage />) })
}

beforeEach(() => vi.clearAllMocks())

describe('public match page at the innings break', () => {
  // Innings 1: 4 + 4 = 8 runs, so the chase target is 9.
  const innings1Balls = [ball(1, 'i1', 4), ball(2, 'i1', 4)]

  it('shows innings 1 score with the target until innings 2 has a ball', async () => {
    setup('innings_break', [INNINGS_1, INNINGS_2], { i1: innings1Balls })
    await renderPage()
    expect(screen.getByText('Innings break')).toBeInTheDocument()
    expect(screen.getByText('Target 9')).toBeInTheDocument()
    expect(screen.getByTestId('match-title')).toHaveTextContent('TCC8/0 (0.2 ov)')
  })

  it('once innings 2 is under way the headline follows it (no break text)', async () => {
    setup('in_progress', [INNINGS_1, { ...INNINGS_2, status: 'in_progress' }], { i1: innings1Balls, i2: [ball(3, 'i2', 1)] })
    await renderPage()
    expect(screen.queryByText(/Innings break/)).not.toBeInTheDocument()
    expect(screen.getByTestId('match-title')).toHaveTextContent('Edenvale CC1/0 (0.1 ov)')
  })
})
