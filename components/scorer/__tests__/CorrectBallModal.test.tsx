import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import CorrectBallModal from '../CorrectBallModal'
import { groupByOver } from '../BallPickerSheet'
import type { BallEvent, MatchPlayer } from '@/lib/cricket/types'

const mp = (id: string, side: 'home' | 'away', extra: Partial<MatchPlayer> = {}): MatchPlayer => ({
  id, match_id: 'm1', player_id: null, opposition_name: id, side, batting_position: null, actual_batting_position: null,
  is_captain: false, is_keeper: false, ...extra,
})
const BAT = [mp('b1', 'home'), mp('b2', 'home'), mp('b3', 'home')]
const FIELD = [mp('f1', 'away'), mp('f2', 'away'), mp('sub', 'away', { is_substitute: true })]
const BOWLERS = FIELD.filter(p => !p.is_substitute)

function ball(over: Partial<BallEvent> = {}): BallEvent {
  return {
    id: 'x', innings_id: 'i', match_id: 'm1', sequence_number: 1, over_number: 0, ball_in_over: 0,
    batter_id: 'b1', non_striker_id: 'b2', bowler_id: 'f1', runs_off_bat: 1, extras_type: null, extras_runs: 0,
    is_boundary_four: false, is_boundary_six: false, dismissal_type: null, dismissed_player_id: null,
    fielder_id: null, fielder_substitute_name: null, penalty_reason: null, penalty_to_fielding: false,
    commentary: null, created_at: '', ...over,
  }
}

function renderModal(b: BallEvent, isLatestBall: boolean) {
  const onSave = vi.fn()
  render(<CorrectBallModal ball={b} playerName={id => id} onSave={onSave} onClose={() => {}}
    battingPlayers={BAT} bowlers={BOWLERS} fieldingPlayers={FIELD} isLatestBall={isLatestBall} />)
  return onSave
}
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save Correction' }))
const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('CorrectBallModal (P2-19)', () => {
  it('corrects striker, non-striker and bowler on any ball', () => {
    const onSave = renderModal(ball(), false)
    pick('Striker', 'b2'); pick('Non-striker', 'b1'); pick('Bowler', 'f2')
    save()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ batter_id: 'b2', non_striker_id: 'b1', bowler_id: 'f2' }))
  })

  it('substitutes cannot bowl but can field', () => {
    renderModal(ball({ dismissal_type: 'caught', dismissed_player_id: 'b1', fielder_id: 'f2' }), true)
    expect(screen.getByLabelText('Bowler').querySelector('option[value="sub"]')).toBeNull()
    expect(screen.getByLabelText('Fielder').querySelector('option[value="sub"]')).not.toBeNull()
  })

  it('latest ball: adds a wicket, and a run out may be of the non-striker', () => {
    const onSave = renderModal(ball({ runs_off_bat: 0 }), true)
    pick('Dismissal', 'run_out')
    fireEvent.click(screen.getByRole('button', { name: 'b2 out' }))
    pick('Fielder', 'f1')
    save()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      dismissal_type: 'run_out', dismissed_player_id: 'b2', fielder_id: 'f1',
    }))
  })

  it('latest ball: removes a wicket', () => {
    const onSave = renderModal(ball({ runs_off_bat: 0, dismissal_type: 'bowled', dismissed_player_id: 'b1' }), true)
    pick('Dismissal', '')
    save()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ dismissal_type: null, dismissed_player_id: null }))
  })

  it('earlier ball: changes only the type/fielder of an existing wicket; cannot add or remove one', () => {
    const onSave = renderModal(ball({ runs_off_bat: 0, dismissal_type: 'bowled', dismissed_player_id: 'b1' }), false)
    const select = screen.getByLabelText('Dismissal')
    expect(select.querySelector('option[value=""]')).toBeNull()
    pick('Dismissal', 'caught'); pick('Fielder', 'f2')
    save()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ dismissal_type: 'caught', dismissed_player_id: 'b1', fielder_id: 'f2' }))
  })

  it('earlier ball without a wicket: dismissal is locked', () => {
    renderModal(ball(), false)
    expect(screen.getByLabelText('Dismissal')).toBeDisabled()
    expect(screen.getByText('A wicket can be added only on the latest ball.')).toBeInTheDocument()
  })

  it('the dismissed batter follows a striker correction', () => {
    const onSave = renderModal(ball({ runs_off_bat: 0, dismissal_type: 'lbw', dismissed_player_id: 'b1' }), false)
    pick('Striker', 'b3')
    save()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ batter_id: 'b3', dismissed_player_id: 'b3' }))
  })

  it('a substitute fielder name survives unless the fielder changes', () => {
    const b = ball({ runs_off_bat: 0, dismissal_type: 'caught', dismissed_player_id: 'b1', fielder_substitute_name: 'J Sub' })
    const onSave = renderModal(b, false)
    save()
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ fielder_id: null, fielder_substitute_name: 'J Sub' }))
  })
})

describe('groupByOver', () => {
  it('groups by legal deliveries; a wide after the sixth ball opens the next over', () => {
    const legal = (id: string) => ball({ id })
    const wide = (id: string) => ball({ id, extras_type: 'wide', extras_runs: 1, runs_off_bat: 0 })
    const balls = [legal('1'), wide('w1'), legal('2'), legal('3'), legal('4'), legal('5'), legal('6'), wide('w2'), legal('7')]
    expect(groupByOver(balls).map(o => o.balls.map(b => b.id))).toEqual([
      ['1', 'w1', '2', '3', '4', '5', '6'], ['w2', '7'],
    ])
  })
})
