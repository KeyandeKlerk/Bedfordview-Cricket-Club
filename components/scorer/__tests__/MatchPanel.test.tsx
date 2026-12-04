import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import MatchPanel from '../MatchPanel'
import type { BallEvent, BatterStats, BowlerStats, InningsState } from '@/lib/cricket/types'

function ball(id: string, o: Partial<BallEvent> = {}): BallEvent {
  return {
    id, innings_id: 'i', match_id: 'm', sequence_number: 1, over_number: 2, ball_in_over: 0, batter_id: 'a', non_striker_id: 'b',
    bowler_id: 'c', runs_off_bat: 0, extras_type: null, extras_runs: 0, is_boundary_four: false, is_boundary_six: false,
    dismissal_type: null, dismissed_player_id: null, fielder_id: null, fielder_substitute_name: null, penalty_reason: null,
    penalty_to_fielding: false, commentary: null, created_at: '', ...o,
  } as BallEvent
}

function batter(id: string, runs: number, balls: number): BatterStats {
  return {
    matchPlayerId: id, name: id, runs, balls, fours: 0, sixes: 0, strikeRate: 0, isStriker: false, isOut: false,
    dismissalType: null, dismissalText: null, dismissalBowlerId: null, dismissalFielderId: null, dismissalFielderSubName: null,
    dismissalFielder2Id: null, dismissalFielder2SubName: null, battingPosition: null,
  }
}

function bowler(id: string, overs: string, maidens: number, runs: number, wickets: number): BowlerStats {
  return { matchPlayerId: id, name: id, overs, legalBalls: 0, runs, wickets, economy: 0, wides: 0, noBalls: 0, maidens }
}

const NAMES: Record<string, string> = { a: 'Jo Smith', b: 'Kay Naidoo', t: 'Tom Mokoena', c: 'Pat Dlamini', d: 'Ben Botha' }
const thisOver = [ball('x1', { runs_off_bat: 1 }), ball('x2', { runs_off_bat: 4, is_boundary_four: true })]

function makeState(o: Partial<InningsState> = {}): InningsState {
  return {
    inningsId: 'i', inningsNumber: 1, battingSide: 'home', totalRuns: 87, wickets: 1, legalBalls: 16, oversDisplay: '2.4',
    extras: { wide: 0, no_ball: 0, bye: 0, leg_bye: 0, penalty: 0, total: 0 },
    batterStats: { a: batter('a', 34, 28), b: batter('b', 12, 15), t: batter('t', 22, 18) },
    bowlerStats: { c: bowler('c', '2.4', 0, 19, 1), d: bowler('d', '3', 0, 22, 2) },
    currentStrikerId: 'a', currentNonStrikerId: 'b', currentBowlerId: 'c',
    currentOverBalls: thisOver, currentOverLegalBalls: 2, completedOvers: [],
    fallOfWickets: [], currentPartnership: { batter1Id: 'a', batter2Id: 'b', runs: 31, balls: 24 }, nextBallIsFreeHit: false,
    ...o,
  }
}

function renderPanel(state: InningsState, extra: Partial<React.ComponentProps<typeof MatchPanel>> = {}) {
  const onBallTap = vi.fn()
  render(
    <MatchPanel state={state} playerName={id => NAMES[id] ?? id} completedOvers={[[ball('o1')], [ball('o2', { runs_off_bat: 2 })]]}
      onBallTap={onBallTap} undo={<button>Undo</button>} detail="full" {...extra} />,
  )
  return { onBallTap }
}

describe('MatchPanel', () => {
  it('marks the striker with * and not the non-striker', () => {
    renderPanel(makeState())
    const [striker, nonStriker] = screen.getAllByTestId('batter-name').map(el => el.parentElement!)
    expect(striker).toHaveTextContent('*Jo Smith')
    expect(nonStriker).toHaveTextContent('Kay Naidoo')
    expect(nonStriker).not.toHaveTextContent('*')
  })

  it("shows the current bowler's figures", () => {
    renderPanel(makeState())
    expect(screen.getByTestId('bowler-name')).toHaveTextContent('Pat Dlamini')
    expect(screen.getByTestId('bowler-figures')).toHaveTextContent('2.4-0-19-1')
  })

  it('shows the last wicket when one has fallen', () => {
    renderPanel(makeState({ fallOfWickets: [{ wicketNumber: 1, runs: 56, matchPlayerId: 't', over: '2.1' }] }))
    expect(screen.getByText(/Last wkt: Tom Mokoena 22/)).toBeInTheDocument()
  })

  it('has no last wicket line before a wicket falls', () => {
    renderPanel(makeState())
    expect(screen.queryByText(/Last wkt/)).toBeNull()
  })

  it('tapping a dot of this over calls onBallTap with that ball', () => {
    const { onBallTap } = renderPanel(makeState())
    fireEvent.click(screen.getByRole('button', { name: 'Over 3 ball 2: four, correct this ball' }))
    expect(onBallTap).toHaveBeenCalledWith(thisOver[1])
  })

  it('full detail adds the partnership, the previous overs and the bowlers so far', () => {
    renderPanel(makeState())
    const panel = screen.getByTestId('match-panel')
    expect(panel).toHaveTextContent('Partnership 31 (24)')
    expect(within(panel).getByText('Over 2')).toBeInTheDocument()
    expect(within(panel).getByText('Over 1')).toBeInTheDocument()
    expect(panel).toHaveTextContent('Ben Botha 3-0-22-2')
  })

  it('compact detail leaves the full-only blocks out', () => {
    renderPanel(makeState({ fallOfWickets: [{ wicketNumber: 1, runs: 56, matchPlayerId: 't', over: '2.1' }] }), { detail: 'compact' })
    const panel = screen.getByTestId('match-panel')
    expect(panel).not.toHaveTextContent('Partnership')
    expect(panel).not.toHaveTextContent('Last wkt')
    expect(panel).not.toHaveTextContent('Ben Botha')
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })
})
