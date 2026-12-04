import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import InningsBreakFlow from '../InningsBreakFlow'
import type { InningsState, MatchPlayer } from '@/lib/cricket/types'
import { dlsTarget } from '@/lib/cricket/dls'
import { pickPlayer } from './pickPlayer'

// InningsBreakFlow has no I/O of its own: ScorerShell's onStartInnings2 calls start_innings. The chase target
// is set by the server when innings 1 closes (end_innings) and passed in as `target`.

// ── Fixtures ──────────────────────────────────────────────────────────────────

const BATTING: MatchPlayer[] = [
  { id: 'b1', match_id: 'm1', player_id: 'p1', opposition_name: null, side: 'away', batting_position: 1, actual_batting_position: null, is_captain: false, is_keeper: false },
  { id: 'b2', match_id: 'm1', player_id: 'p2', opposition_name: null, side: 'away', batting_position: 2, actual_batting_position: null, is_captain: false, is_keeper: false },
  { id: 'b3', match_id: 'm1', player_id: 'p3', opposition_name: null, side: 'away', batting_position: 3, actual_batting_position: null, is_captain: false, is_keeper: false },
]

const BOWLING: MatchPlayer[] = [
  { id: 'bwl1', match_id: 'm1', player_id: 'p10', opposition_name: null, side: 'home', batting_position: null, actual_batting_position: null, is_captain: false, is_keeper: false },
]

function makeState(overrides: Partial<InningsState> = {}): InningsState {
  return {
    inningsId: 'inn1',
    inningsNumber: 1,
    battingSide: 'home',
    totalRuns: 150,
    wickets: 6,
    legalBalls: 120, // 20 overs = full innings
    oversDisplay: '20.0',
    extras: { wide: 0, no_ball: 0, bye: 0, leg_bye: 0, penalty: 0, total: 0 },
    batterStats: {},
    bowlerStats: {},
    currentStrikerId: null,
    currentNonStrikerId: null,
    currentBowlerId: null,
    currentOverBalls: [],
    currentOverLegalBalls: 6,
    completedOvers: [],
    fallOfWickets: [],
    currentPartnership: null,
    nextBallIsFreeHit: false,
    ...overrides,
  }
}

const NAME_MAP: Record<string, string> = { b1: 'Batter One', b2: 'Batter Two', b3: 'Batter Three', bwl1: 'Bowler One' }

function renderFlow(props: Partial<React.ComponentProps<typeof InningsBreakFlow>> = {}) {
  const onStartInnings2 = vi.fn((_o1: string, _o2: string, _b: string, _dls: { overs: number; target: number } | null) => Promise.resolve(null as string | null))
  render(
    <InningsBreakFlow
      completedState={makeState()}
      innings2BattingSide="away"
      oversPerInnings={20}
      target={null}
      battingPlayers={BATTING}
      bowlingPlayers={BOWLING}
      playerName={id => NAME_MAP[id] ?? id}
      onStartInnings2={onStartInnings2}
      {...props}
    />
  )
  return { onStartInnings2 }
}

async function pickOpenersAndBowler() {
  fireEvent.click(screen.getByText('Set Up Innings 2 →'))
  fireEvent.click(screen.getByText('Select Opening Batter 1…'))
  await waitFor(() => screen.getByText('Batter One'))
  pickPlayer(screen.getByRole('dialog', { name: 'Select Next Batter' }), 'Batter One')
  fireEvent.click(screen.getByText('Select Opening Batter 2…'))
  await waitFor(() => screen.getByText('Batter Two'))
  pickPlayer(screen.getByRole('dialog', { name: 'Select Next Batter' }), 'Batter Two')
  fireEvent.click(screen.getByText('Select Opening Bowler…'))
  await waitFor(() => screen.getByText('Bowler One'))
  pickPlayer(screen.getByRole('dialog', { name: 'Select Bowler' }), 'Bowler One')
}

// ── Target display ────────────────────────────────────────────────────────────

describe('Target display', () => {
  it('shows the server target when known (includes penalty runs)', () => {
    renderFlow({ completedState: makeState({ totalRuns: 150 }), target: 156 })
    expect(screen.getByText('Target to win')).toBeInTheDocument()
    expect(screen.getByText('156')).toBeInTheDocument()
  })

  it('falls back to totalRuns + 1 before the server target is loaded', () => {
    renderFlow({ completedState: makeState({ totalRuns: 150 }), target: null })
    expect(screen.getByText('151')).toBeInTheDocument()
  })

  it('offers DLS when innings 1 ended before the full allocation', () => {
    renderFlow({ completedState: makeState({ legalBalls: 90 }), oversPerInnings: 20 })
    expect(screen.getByRole('checkbox')).toBeInTheDocument()
    expect(screen.getByText('Apply DLS method')).toBeInTheDocument()
  })

  it('does NOT offer DLS when innings 1 used all scheduled overs', () => {
    renderFlow({ completedState: makeState({ legalBalls: 120 }), oversPerInnings: 20 })
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('DLS on: overs default to team 1 overs and the DLS target replaces score + 1', () => {
    renderFlow({ completedState: makeState({ legalBalls: 90, totalRuns: 150 }), oversPerInnings: 20 })
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByText('DLS target to win')).toBeInTheDocument()
    expect(screen.getByRole('spinbutton')).toHaveValue(15)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '10' } })
    expect(screen.getAllByText(String(dlsTarget(150, 15, 10))).length).toBeGreaterThan(0)
  })
})

// ── Set Up Innings 2 → pre-match ──────────────────────────────────────────────

describe('Pre-match phase', () => {
  it('Set Up Innings 2 goes to opener selection without writing anything', () => {
    const { onStartInnings2 } = renderFlow()
    fireEvent.click(screen.getByText('Set Up Innings 2 →'))
    expect(screen.getByText('Select Opening Batter 1…')).toBeInTheDocument()
    expect(screen.getByText('Select Opening Batter 2…')).toBeInTheDocument()
    expect(screen.getByText('Select Opening Bowler…')).toBeInTheDocument()
    expect(onStartInnings2).not.toHaveBeenCalled()
  })

  it('Start Scoring button is disabled until all three are selected', () => {
    renderFlow()
    fireEvent.click(screen.getByText('Set Up Innings 2 →'))
    expect(screen.getByRole('button', { name: /Start Scoring/i })).toBeDisabled()
  })

  it('Start Scoring calls onStartInnings2 with the openers and bowler', async () => {
    const { onStartInnings2 } = renderFlow()
    await pickOpenersAndBowler()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start Scoring/i }))
    })
    expect(onStartInnings2).toHaveBeenCalledOnce()
    expect(onStartInnings2).toHaveBeenCalledWith('b1', 'b2', 'bwl1', null)
  })

  it('with DLS, Start Scoring passes the revised overs and DLS target', async () => {
    const { onStartInnings2 } = renderFlow({ completedState: makeState({ legalBalls: 90, totalRuns: 150 }), oversPerInnings: 20 })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '10' } })
    await pickOpenersAndBowler()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start Scoring/i }))
    })
    expect(onStartInnings2).toHaveBeenCalledWith('b1', 'b2', 'bwl1', { overs: 10, target: dlsTarget(150, 15, 10) })
  })

  it('shows the error returned by onStartInnings2', async () => {
    const { onStartInnings2 } = renderFlow()
    onStartInnings2.mockResolvedValueOnce('Another scorer has taken over scoring for this match.')
    await pickOpenersAndBowler()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start Scoring/i }))
    })
    expect(screen.getByText('Another scorer has taken over scoring for this match.')).toBeInTheDocument()
  })

  it('Start Scoring is disabled with the reason when writes are unavailable', async () => {
    renderFlow({ disabledReason: 'Needs a connection — reconnect and try again.' })
    await pickOpenersAndBowler()
    expect(screen.getByRole('button', { name: /Start Scoring/i })).toBeDisabled()
    expect(screen.getByText('Needs a connection — reconnect and try again.')).toBeInTheDocument()
  })
})
