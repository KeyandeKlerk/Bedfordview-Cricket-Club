import { describe, it, expect, vi, beforeEach } from 'vitest'
import { within, render, screen, fireEvent, act, waitFor } from '@testing-library/react'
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
  const onScorecard = vi.fn()
  render(
    <InningsBreakFlow
      completedState={makeState()}
      innings2BattingSide="away"
      oversPerInnings={20}
      target={null}
      battingPlayers={BATTING}
      bowlingPlayers={BOWLING}
      playerName={id => NAME_MAP[id] ?? id}
      battingName="TCC"
      chasingName="Edenvale CC"
      onScorecard={onScorecard}
      onStartInnings2={onStartInnings2}
      {...props}
    />
  )
  return { onStartInnings2, onScorecard }
}

async function pickOpenersAndBowler() {
  fireEvent.click(screen.getByRole('button', { name: "Start Edenvale CC's innings" }))
  // Batting positions 1 and 2 open; the bowler is chosen.
  await waitFor(() => screen.getByText('Bowler One'))
  fireEvent.click(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).getByRole('button', { name: 'Bowler One' }))
}

// ── Target display ────────────────────────────────────────────────────────────

describe('Innings summary', () => {
  it('shows the innings summary', () => {
    renderFlow({ completedState: makeState({
      totalRuns: 150, wickets: 6, legalBalls: 120,
      extras: { wide: 8, no_ball: 3, bye: 0, leg_bye: 3, penalty: 0, total: 14 },
      batterStats: { b1: { matchPlayerId: 'b1', runs: 44, balls: 41, isOut: true } as never },
      bowlerStats: { bwl1: { matchPlayerId: 'bwl1', wickets: 3, runs: 38 } as never },
    }) })
    const summary = screen.getByRole('region', { name: 'TCC innings' })
    expect(summary).toHaveTextContent('150/6')
    expect(summary).toHaveTextContent('TCC innings · 20.0 overs')
    expect(summary).toHaveTextContent('Top scoreBatter One 44 (41)')
    expect(summary).toHaveTextContent('Best bowlingBowler One 3-38')
    expect(summary).toHaveTextContent('Extras14 (w 8, nb 3, lb 3)')
  })

  it('View full scorecard calls onScorecard', () => {
    const { onScorecard } = renderFlow()
    fireEvent.click(screen.getByRole('button', { name: 'See the full scorecard' }))
    expect(onScorecard).toHaveBeenCalled()
  })
})

describe('Target display', () => {
  it('the target card says who needs what (the server target, with penalty runs)', () => {
    renderFlow({ completedState: makeState({ totalRuns: 150 }), target: 156 })
    expect(screen.getByText('Edenvale CC need 156 to win')).toBeInTheDocument()
    expect(screen.getByText('from 20 overs · 7.80 an over')).toBeInTheDocument()
  })

  it('falls back to totalRuns + 1 before the server target is loaded', () => {
    renderFlow({ completedState: makeState({ totalRuns: 150 }), target: null })
    expect(screen.getByText('Edenvale CC need 151 to win')).toBeInTheDocument()
  })

  it('DLS is behind the revise link, whatever the first innings length', () => {
    renderFlow({ completedState: makeState({ legalBalls: 120 }), oversPerInnings: 20 })
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Rain? Revise the target (DLS)' }))
    expect(screen.getByRole('checkbox', { name: 'Apply DLS method' })).toBeInTheDocument()
  })

  it('DLS on: overs default to team 1 overs and the DLS target replaces score + 1', () => {
    renderFlow({ completedState: makeState({ legalBalls: 90, totalRuns: 150 }), oversPerInnings: 20 })
    fireEvent.click(screen.getByRole('button', { name: 'Rain? Revise the target (DLS)' }))
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('spinbutton')).toHaveValue(15)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '10' } })
    expect(screen.getByText(`Edenvale CC need ${dlsTarget(150, 15, 10)} to win (DLS)`)).toBeInTheDocument()
    expect(screen.getByText(/^from 10 overs · /)).toBeInTheDocument()
  })
})

// ── Set Up Innings 2 → pre-match ──────────────────────────────────────────────

describe('Pre-match phase', () => {
  it("Start <side>'s innings goes to the openers without writing anything", () => {
    const { onStartInnings2 } = renderFlow()
    fireEvent.click(screen.getByRole('button', { name: "Start Edenvale CC's innings" }))
    expect(screen.getByRole('button', { name: /^On strike/ })).toBeInTheDocument()
    expect(onStartInnings2).not.toHaveBeenCalled()
  })

  it('openers are preselected from the batting order, the bowler is not', () => {
    renderFlow({ battingPlayers: [BATTING[2], BATTING[1], BATTING[0]] })
    fireEvent.click(screen.getByRole('button', { name: "Start Edenvale CC's innings" }))
    expect(screen.getByRole('button', { name: 'On strike Batter One' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Non-striker Batter Two' })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Opening bowler · tap one' })).queryByRole('button', { pressed: true })).toBeNull()
  })

  it('a changed striker is sent', async () => {
    const { onStartInnings2 } = renderFlow()
    await pickOpenersAndBowler()
    fireEvent.click(screen.getByRole('button', { name: /^On strike/ }))
    pickPlayer(screen.getByRole('dialog', { name: 'Choose opener' }), 'Batter Three')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Start scoring/i })) })
    expect(onStartInnings2).toHaveBeenCalledWith('b3', 'b2', 'bwl1', null)
  })

  it('Start Scoring button is disabled until the bowler is chosen', () => {
    renderFlow()
    fireEvent.click(screen.getByRole('button', { name: "Start Edenvale CC's innings" }))
    expect(screen.getByRole('button', { name: /Start scoring/i })).toBeDisabled()
  })

  it('Start Scoring calls onStartInnings2 with the openers and bowler', async () => {
    const { onStartInnings2 } = renderFlow()
    await pickOpenersAndBowler()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start scoring/i }))
    })
    expect(onStartInnings2).toHaveBeenCalledOnce()
    expect(onStartInnings2).toHaveBeenCalledWith('b1', 'b2', 'bwl1', null)
  })

  it('with DLS, Start Scoring passes the revised overs and DLS target', async () => {
    const { onStartInnings2 } = renderFlow({ completedState: makeState({ legalBalls: 90, totalRuns: 150 }), oversPerInnings: 20 })
    fireEvent.click(screen.getByRole('button', { name: 'Rain? Revise the target (DLS)' }))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '10' } })
    await pickOpenersAndBowler()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start scoring/i }))
    })
    expect(onStartInnings2).toHaveBeenCalledWith('b1', 'b2', 'bwl1', { overs: 10, target: dlsTarget(150, 15, 10) })
  })

  it('shows the error returned by onStartInnings2', async () => {
    const { onStartInnings2 } = renderFlow()
    onStartInnings2.mockResolvedValueOnce('Another scorer has taken over scoring for this match.')
    await pickOpenersAndBowler()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start scoring/i }))
    })
    expect(screen.getByText('Another scorer has taken over scoring for this match.')).toBeInTheDocument()
  })

  it('Start Scoring is disabled with the reason when writes are unavailable', async () => {
    renderFlow({ disabledReason: 'Needs a connection — reconnect and try again.' })
    await pickOpenersAndBowler()
    expect(screen.getByRole('button', { name: /Start scoring/i })).toBeDisabled()
    expect(screen.getByText('Needs a connection — reconnect and try again.')).toBeInTheDocument()
  })
})
