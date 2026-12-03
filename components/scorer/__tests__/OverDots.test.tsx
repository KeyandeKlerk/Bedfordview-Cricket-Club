import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import OverDots, { describeBall } from '../OverDots'
import type { BallEvent } from '@/lib/cricket/types'

function ball(id: string, o: Partial<BallEvent> = {}): BallEvent {
  return {
    id, innings_id: 'i', match_id: 'm', sequence_number: 1, over_number: 2, ball_in_over: 0, batter_id: 'a', non_striker_id: 'b',
    bowler_id: 'c', runs_off_bat: 0, extras_type: null, extras_runs: 0, is_boundary_four: false, is_boundary_six: false,
    dismissal_type: null, dismissed_player_id: null, fielder_id: null, fielder_substitute_name: null, penalty_reason: null,
    penalty_to_fielding: false, commentary: null, created_at: '', ...o,
  } as BallEvent
}

describe('OverDots', () => {
  it('tappable dots are buttons with an accessible name and call onBallTap', () => {
    const onBallTap = vi.fn()
    const balls = [ball('1'), ball('2', { runs_off_bat: 4, is_boundary_four: true }), ball('3', { dismissal_type: 'bowled', dismissed_player_id: 'a' })]
    render(<OverDots balls={balls} onBallTap={onBallTap} overNumber={3} />)
    expect(screen.getAllByRole('button')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Over 3 ball 2: four, correct this ball' }))
    expect(onBallTap).toHaveBeenCalledWith(balls[1])
    expect(screen.getByRole('button', { name: 'Over 3 ball 1: dot ball, correct this ball' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Over 3 ball 3: wicket, bowled, correct this ball' })).toBeInTheDocument()
  })

  it('without an over number the name still says which ball', () => {
    render(<OverDots balls={[ball('1', { extras_type: 'wide', extras_runs: 1 })]} onBallTap={() => undefined} />)
    expect(screen.getByRole('button', { name: 'ball 1: wide, correct this ball' })).toBeInTheDocument()
  })

  it('read-only dots are not buttons', () => {
    render(<OverDots balls={[ball('1'), ball('2')]} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('describes extras and runs in words', () => {
    expect(describeBall(ball('x', { extras_type: 'no_ball', extras_runs: 1, runs_off_bat: 2 }))).toBe('no ball, 2 off the bat')
    expect(describeBall(ball('x', { extras_type: 'leg_bye', extras_runs: 2 }))).toBe('2 leg byes')
    expect(describeBall(ball('x', { extras_type: 'wide', extras_runs: 3 }))).toBe('wide plus 2')
    expect(describeBall(ball('x', { runs_off_bat: 6, is_boundary_six: true }))).toBe('six')
    expect(describeBall(ball('x', { runs_off_bat: 1 }))).toBe('one run')
  })
})
