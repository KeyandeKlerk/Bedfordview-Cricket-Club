import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import ExtraRunsModal from '../ExtraRunsModal'
import { toBallInput } from '../scorerIo'
import type { BallEvent } from '@/lib/cricket/types'

describe('no-ball runs (P2-22)', () => {
  function open() {
    const onConfirm = vi.fn()
    render(<ExtraRunsModal extrasType="no_ball" onConfirm={onConfirm} onClose={() => {}} />)
    return onConfirm
  }

  it('bat runs by default: 1 extra, runs to the batter', () => {
    const onConfirm = open()
    fireEvent.click(screen.getByRole('button', { name: '4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(onConfirm).toHaveBeenCalledWith(1, 4, 'bat')
  })

  it('byes: extras = 1 + byes, nothing to the batter', () => {
    const onConfirm = open()
    fireEvent.click(screen.getByRole('button', { name: 'Byes' }))
    fireEvent.click(screen.getByRole('button', { name: '2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(onConfirm).toHaveBeenCalledWith(3, 0, 'bye')
  })

  it('leg-byes', () => {
    const onConfirm = open()
    fireEvent.click(screen.getByRole('button', { name: 'Leg-byes' }))
    fireEvent.click(screen.getByRole('button', { name: '1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(onConfirm).toHaveBeenCalledWith(2, 0, 'leg_bye')
  })
})

describe('toBallInput', () => {
  const base = {
    id: 'b', innings_id: 'i', match_id: 'm', sequence_number: 1, over_number: 0, ball_in_over: 0,
    batter_id: 'A', non_striker_id: 'B', bowler_id: 'X', runs_off_bat: 0, extras_type: null, extras_runs: 0,
    is_boundary_four: false, is_boundary_six: false, dismissal_type: null, dismissed_player_id: null,
    fielder_id: null, fielder_substitute_name: null, penalty_reason: null, penalty_to_fielding: false,
    commentary: null, created_at: '',
  } satisfies BallEvent
  it('sends noball_runs_type only on a no-ball (bat by default)', () => {
    expect(toBallInput({ ...base, extras_type: 'no_ball', extras_runs: 3, noball_runs_type: 'bye' }).noball_runs_type).toBe('bye')
    expect(toBallInput({ ...base, extras_type: 'no_ball', extras_runs: 1 }).noball_runs_type).toBe('bat')
    expect(toBallInput({ ...base, extras_type: 'bye', extras_runs: 1 }).noball_runs_type).toBeNull()
  })
  it('marks penalties and retirements as non-deliveries', () => {
    expect(toBallInput({ ...base, extras_type: 'penalty', extras_runs: 5 }).is_non_delivery).toBe(true)
    expect(toBallInput({ ...base, dismissal_type: 'retired_hurt', dismissed_player_id: 'A' }).is_non_delivery).toBe(true)
    expect(toBallInput({ ...base, runs_off_bat: 1 }).is_non_delivery).toBe(false)
  })
})
