import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { LocalInningsCard } from '@/lib/cricket/localScorecard'

const cricket = vi.hoisted(() => ({
  getScorecard: vi.fn(),
  getAllMatchBalls: vi.fn(),
}))
vi.mock('@/lib/db/cricket', () => cricket)
vi.mock('@/lib/supabase/browser', () => ({ createBrowserDb: () => ({}) }))

import ScorecardPanel from '../ScorecardPanel'

const CURRENT: LocalInningsCard = {
  batting: [{ name: 'Kay Naidoo', howOut: 'not out', runs: 7, balls: 5, fours: 1, sixes: 0 }],
  bowling: [{ name: 'Opp Bowler', overs: '0.5', maidens: 0, runs: 7, wickets: 0 }],
  extras: { wide: 0, no_ball: 0, bye: 0, leg_bye: 0, penalty: 0, total: 0 },
  total: '7/0 (0.5 ov)', fow: [], partnerships: ['7* (5b) Kay Naidoo & Jo Smith'],
}

function ball(seq: number, o: Record<string, unknown> = {}) {
  return {
    id: `b${seq}`, innings_id: 'inn-1', match_id: 'm', sequence_number: seq, over_number: 0, ball_in_over: seq,
    batter_id: 'o1', non_striker_id: 'o2', bowler_id: 'h1', runs_off_bat: 0, extras_type: null, extras_runs: 0,
    is_boundary_four: false, is_boundary_six: false, is_non_delivery: false, dismissal_type: null, dismissed_player_id: null,
    fielder_id: null, fielder2_id: null, penalty_to_fielding: false, created_at: '', ...o,
  }
}

let matchSeq = 0
beforeEach(() => {
  matchSeq++
  cricket.getScorecard.mockReset().mockResolvedValue({
    innings: [
      { id: 'inn-1', innings_number: 1, batting_side: 'away', status: 'completed', bonus_runs: 0 },
      { id: 'inn-2', innings_number: 2, batting_side: 'home', status: 'in_progress', bonus_runs: 0 },
    ],
    batting: [
      { innings_id: 'inn-1', match_player_id: 'o1', player_name: 'Opp Opener', dismissal_text: 'c Smith b Jones', not_out: false },
    ],
    bowling: [],
    players: [
      { id: 'o1', display_name: 'Opp Opener' }, { id: 'o2', display_name: 'Opp Two' }, { id: 'h1', display_name: 'Jones' },
    ],
  })
  cricket.getAllMatchBalls.mockReset().mockResolvedValue([
    ball(1, { runs_off_bat: 4, is_boundary_four: true }),
    ball(2, { dismissal_type: 'caught', dismissed_player_id: 'o1', fielder_id: 'h2' }),
  ])
})

const props = () => ({
  matchId: `match-${matchSeq}`, currentInningsId: 'inn-2', current: CURRENT, currentLabel: 'Innings 2 · Home',
})

describe('ScorecardPanel', () => {
  it('online: reads the scorecard once and shows innings 1 from it plus the current innings', async () => {
    render(<ScorecardPanel {...props()} online variant="tab" />)
    const first = await screen.findByRole('region', { name: /Innings 1/ })
    expect(within(first).getByText('Opp Opener')).toBeInTheDocument()
    expect(within(first).getByText('c Smith b Jones')).toBeInTheDocument()
    expect(within(first).getByText('4/1 (0.2 ov)')).toBeInTheDocument()
    expect(within(first).getByText('1-4 (Opp Opener, 0.2)')).toBeInTheDocument()

    const current = screen.getByRole('region', { name: 'Innings 2 · Home' })
    expect(within(current).getByText('Kay Naidoo')).toBeInTheDocument()
    expect(within(current).getByText('7/0 (0.5 ov)')).toBeInTheDocument()
    expect(cricket.getScorecard).toHaveBeenCalledTimes(1)
    expect(cricket.getAllMatchBalls).toHaveBeenCalledTimes(1)
    expect(cricket.getAllMatchBalls).toHaveBeenCalledWith(expect.anything(), `match-${matchSeq}`, 'inn-1')
    expect(screen.queryByText('Full scorecard needs a connection')).not.toBeInTheDocument()
  })

  it('reopening in the same innings uses what it already read', async () => {
    const p = props()
    const { unmount } = render(<ScorecardPanel {...p} online variant="tab" />)
    await screen.findByRole('region', { name: /Innings 1/ })
    unmount()
    render(<ScorecardPanel {...p} online={false} variant="tab" />)
    expect(screen.getByRole('region', { name: /Innings 1/ })).toBeInTheDocument()
    expect(cricket.getScorecard).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Full scorecard needs a connection')).not.toBeInTheDocument()
  })

  it('offline: does not read and says the full scorecard needs a connection', () => {
    render(<ScorecardPanel {...props()} online={false} variant="tab" />)
    expect(cricket.getScorecard).not.toHaveBeenCalled()
    expect(screen.getByText('Full scorecard needs a connection')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Innings 2 · Home' })).toBeInTheDocument()
  })

  it('dialog: titled Scorecard, closes with ✕ and with Escape', async () => {
    const onClose = vi.fn()
    render(<ScorecardPanel {...props()} online variant="dialog" onClose={onClose} />)
    const dialog = screen.getByRole('dialog', { name: 'Scorecard' })
    await screen.findByRole('region', { name: /Innings 1/ })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close scorecard' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('a failed read leaves the current innings and says so', async () => {
    cricket.getScorecard.mockRejectedValueOnce(new Error('boom'))
    render(<ScorecardPanel {...props()} online variant="tab" />)
    await waitFor(() => expect(screen.getByText(/Couldn.t load the earlier innings/)).toBeInTheDocument())
    expect(screen.getByRole('region', { name: 'Innings 2 · Home' })).toBeInTheDocument()
  })
})

describe('ScorecardPanel swipe and loading', () => {
  it('a swipe down on the dialog header closes it; a short drag does not', () => {
    const onClose = vi.fn()
    render(<ScorecardPanel {...props()} online={false} variant="dialog" onClose={onClose} />)
    const header = screen.getByTestId('scorecard-header')
    fireEvent.pointerDown(header, { clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(header, { clientY: 50, pointerId: 1 })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.pointerDown(header, { clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(header, { clientY: 100, pointerId: 1 })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows a loading line while the online read is in flight', async () => {
    let resolve!: (v: unknown) => void
    cricket.getScorecard.mockReturnValueOnce(new Promise(r => { resolve = r }))
    render(<ScorecardPanel {...props()} online variant="tab" />)
    expect(screen.getByText('Loading earlier innings…')).toBeInTheDocument()
    resolve({ innings: [], batting: [], bowling: [], players: [] })
    await waitFor(() => expect(screen.queryByText('Loading earlier innings…')).not.toBeInTheDocument())
  })
})
