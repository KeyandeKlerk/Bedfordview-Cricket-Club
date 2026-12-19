import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import WicketModal from '../WicketModal'
import type { MatchPlayer } from '@/lib/cricket/types'

const FIELDING_PLAYERS: MatchPlayer[] = [
  { id: 'f1', match_id: 'm1', player_id: 'p10', opposition_name: null, side: 'away', batting_position: null, actual_batting_position: null, is_captain: false, is_keeper: true },
  { id: 'f2', match_id: 'm1', player_id: 'p11', opposition_name: null, side: 'away', batting_position: null, actual_batting_position: null, is_captain: true, is_keeper: false },
  { id: 'f3', match_id: 'm1', player_id: 'p12', opposition_name: null, side: 'away', batting_position: null, actual_batting_position: null, is_captain: false, is_keeper: false },
]
const NAME_MAP: Record<string, string> = { mp1: 'Striker Name', mp2: 'Non-Striker Name', f1: 'Keeper Brown', f2: 'Captain Smith', f3: 'Extra Fielder', bw: 'Bowler Adams' }
const playerName = (id: string) => NAME_MAP[id] ?? id
// The striker has faced balls (no timed out); the non-striker has not.
const getBallsFaced = (id: string) => (id === 'mp1' ? 10 : 0)
const pick = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const LEGAL = { runs_off_bat: 0, extras_type: null, extras_runs: 0 }

function renderModal(overrides: Partial<React.ComponentProps<typeof WicketModal>> = {}) {
  const onConfirm = vi.fn()
  const onClose = vi.fn()
  render(
    <WicketModal strikerId="mp1" nonStrikerId="mp2" fieldingPlayers={FIELDING_PLAYERS} isFreeHit={false} playerName={playerName}
      getBallsFaced={getBallsFaced} bowlerId="bw" onConfirm={onConfirm} onClose={onClose} {...overrides} />,
  )
  return { onConfirm, onClose }
}

describe('the sheet', () => {
  it('is titled Wicket with the bowler, and the striker is out by default', () => {
    renderModal()
    expect(screen.getByRole('dialog', { name: 'Wicket' })).toBeInTheDocument()
    expect(screen.getByText('Bowler: Bowler Adams')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Striker Name/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('wicket-readback')).toHaveTextContent('Striker Name out')
  })

  it('offers Bowled, Caught, LBW, Run out, Stumped and Other… in the grid', () => {
    renderModal()
    for (const n of ['Bowled', 'Caught', 'LBW', 'Run out', 'Stumped']) expect(screen.getByRole('button', { name: n })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Other…' })).toHaveAttribute('aria-expanded', 'false')
    pick('Other…')
    expect(screen.getByRole('button', { name: 'Hit wicket' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Timed out' })).toBeNull() // the striker has faced balls
  })

  it('Timed out is offered for a batter who has faced no ball', () => {
    renderModal()
    pick(/Non-Striker Name/)
    pick('Other…')
    expect(screen.getByRole('button', { name: 'Timed out' })).toBeInTheDocument()
  })

  it('Cancel and the overlay close it; a tap inside does not', () => {
    const { onClose } = renderModal()
    fireEvent.click(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
    pick('Cancel')
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('recording', () => {
  it('Bowled records at once (striker) and closes', () => {
    const { onConfirm, onClose } = renderModal()
    pick('Bowled')
    expect(onConfirm).toHaveBeenCalledWith({
      dismissalType: 'bowled', dismissedPlayerId: 'mp1', fielderId: null, fielderSubstituteName: null,
      fielder2Id: null, fielder2SubstituteName: null, ballFields: LEGAL,
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('the non-striker can be the one out', () => {
    const { onConfirm } = renderModal()
    pick(/Non-Striker Name/)
    pick('LBW')
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ dismissalType: 'lbw', dismissedPlayerId: 'mp2' }))
  })

  it('Hit wicket, Handled ball and Obstructing record at once', () => {
    for (const [name, type] of [['Hit wicket', 'hit_wicket'], ['Handled ball', 'handled_ball'], ['Obstructing', 'obstructing_field']] as const) {
      const { onConfirm } = renderModal()
      pick('Other…')
      pick(name)
      expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ dismissalType: type }))
      document.body.innerHTML = ''
    }
  })

  it('Caught: one tap on the fielder records, read back as on the scorecard', () => {
    const { onConfirm } = renderModal()
    pick('Caught')
    expect(screen.getByText('Caught by')).toBeInTheDocument()
    expect(screen.getByTestId('wicket-readback')).toHaveTextContent(/^Striker Name caught$/)
    const list = screen.getByRole('list', { name: 'Fielders' })
    expect(within(list).getAllByRole('button').map(b => b.textContent)).toEqual(['Keeper Brown (wk)', 'Captain Smith(c)', 'Extra Fielder'])
    fireEvent.click(within(list).getByRole('button', { name: /Extra Fielder/ }))
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ dismissalType: 'caught', fielderId: 'f3', ballFields: LEGAL }))
  })

  it('Stumped lists the keeper first, marked', () => {
    renderModal()
    pick('Stumped')
    const first = within(screen.getByRole('list', { name: 'Fielders' })).getAllByRole('button')[0]
    expect(first).toHaveTextContent('Keeper Brown')
    expect(first).toHaveAttribute('data-suggested', 'true')
  })

  it('a substitute fielder is typed and recorded by name', () => {
    const { onConfirm } = renderModal()
    pick('Caught')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Substitute fielder' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Substitute fielder name' }), { target: { value: '  Sub Jones ' } })
    pick('Record')
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ dismissalType: 'caught', fielderId: null, fielderSubstituteName: 'Sub Jones' }))
  })

  it('a blank substitute name is recorded as null', () => {
    const { onConfirm } = renderModal()
    pick('Caught')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Substitute fielder' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Substitute fielder name' }), { target: { value: '   ' } })
    pick('Record')
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ fielderSubstituteName: null }))
  })

  it('Back returns to the grid and clears the fielder', () => {
    const { onConfirm } = renderModal()
    pick('Caught')
    pick('Back')
    expect(screen.getByRole('button', { name: 'Bowled' })).toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('Retired hurt asks first; Back records nothing', () => {
    const { onConfirm } = renderModal()
    pick('Other…')
    pick('Retired hurt')
    expect(screen.getByText(/Not a wicket/)).toBeInTheDocument()
    pick('Back')
    expect(onConfirm).not.toHaveBeenCalled()
    pick('Retired hurt') // Other… stays open
    pick('Record retired hurt')
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ dismissalType: 'retired_hurt' }))
  })
})

describe('run out: fielder, then the runs completed', () => {
  function runOut(opts: { delivery?: string; runs?: number; kind?: string; second?: string } = {}) {
    const r = renderModal()
    if (opts.delivery) pick(opts.delivery)
    pick('Run out')
    fireEvent.click(within(screen.getByRole('list', { name: 'Fielders' })).getByRole('button', { name: /Keeper Brown/ }))
    expect(screen.getByText('Runs completed before the run out')).toBeInTheDocument()
    if (opts.kind) pick(opts.kind)
    if (opts.second) fireEvent.change(screen.getByRole('combobox', { name: 'Second fielder (optional)' }), { target: { value: opts.second } })
    pick(`${opts.runs ?? 0} run${opts.runs === 1 ? '' : 's'} completed`)
    return r
  }

  it('no runs off a legal ball', () => {
    const { onConfirm } = runOut()
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ dismissalType: 'run_out', fielderId: 'f1', fielder2Id: null, ballFields: LEGAL }))
  })

  it('1 off the bat, with a second fielder in the read-back', () => {
    const { onConfirm } = runOut({ runs: 1, second: 'f3' })
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ fielder2Id: 'f3', ballFields: { runs_off_bat: 1, extras_type: null, extras_runs: 0 } }))
  })

  it('2 byes', () => {
    const { onConfirm } = runOut({ runs: 2, kind: 'Byes' })
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ ballFields: { runs_off_bat: 0, extras_type: 'bye', extras_runs: 2 } }))
  })

  it('off a wide with 1 run: wide + 1 extra', () => {
    const { onConfirm } = runOut({ delivery: 'Wide', runs: 1 })
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ ballFields: { runs_off_bat: 0, extras_type: 'wide', extras_runs: 2 } }))
  })

  it('off a no-ball with 1 off the bat, and with 2 leg byes', () => {
    const a = runOut({ delivery: 'No ball', runs: 1 })
    expect(a.onConfirm).toHaveBeenCalledWith(expect.objectContaining({ ballFields: { runs_off_bat: 1, extras_type: 'no_ball', extras_runs: 1, noball_runs_type: 'bat' } }))
    document.body.innerHTML = ''
    const b = runOut({ delivery: 'No ball', runs: 2, kind: 'Leg byes' })
    expect(b.onConfirm).toHaveBeenCalledWith(expect.objectContaining({ ballFields: { runs_off_bat: 0, extras_type: 'no_ball', extras_runs: 3, noball_runs_type: 'leg_bye' } }))
  })
})

describe('only what this ball allows', () => {
  it('a wide allows stumped, run out, hit wicket and obstructing, never bowled, caught or lbw', () => {
    renderModal()
    pick('Wide')
    for (const n of ['Bowled', 'Caught', 'LBW']) expect(screen.getByRole('button', { name: n })).toBeDisabled()
    for (const n of ['Stumped', 'Run out', 'Hit wicket', 'Obstructing']) expect(screen.getByRole('button', { name: n })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Retired hurt' })).toBeNull()
  })

  it('a no-ball allows run out, obstructing and handled ball only', () => {
    renderModal()
    pick('No ball')
    for (const n of ['Bowled', 'Caught', 'LBW', 'Stumped']) expect(screen.getByRole('button', { name: n })).toBeDisabled()
    for (const n of ['Run out', 'Obstructing', 'Handled ball']) expect(screen.getByRole('button', { name: n })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Hit wicket' })).toBeNull()
  })

  it('a free hit: the note, and only the no-ball dismissals', () => {
    renderModal({ isFreeHit: true })
    expect(screen.getByRole('note')).toHaveTextContent(/Free hit/)
    for (const n of ['Bowled', 'Caught', 'LBW', 'Stumped']) expect(screen.getByRole('button', { name: n })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Run out' })).toBeEnabled()
    pick('Wide')
    expect(screen.getByRole('button', { name: 'Stumped' })).toBeDisabled()
  })

  it('an extra armed on the pad is applied: stumped off a wide records the wide', () => {
    const { onConfirm } = renderModal({ armed: 'wide' })
    expect(screen.getByRole('button', { name: 'Wide' })).toHaveAttribute('aria-pressed', 'true')
    pick('Stumped')
    fireEvent.click(within(screen.getByRole('list', { name: 'Fielders' })).getByRole('button', { name: /Keeper Brown/ }))
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      dismissalType: 'stumped', fielderId: 'f1', ballFields: { runs_off_bat: 0, extras_type: 'wide', extras_runs: 1 },
    }))
  })

  it('armed byes become a run out after byes', () => {
    renderModal({ armed: 'bye' })
    pick('Run out')
    fireEvent.click(within(screen.getByRole('list', { name: 'Fielders' })).getByRole('button', { name: /Keeper Brown/ }))
    expect(screen.getByRole('button', { name: 'Byes' })).toHaveAttribute('aria-pressed', 'true')
  })
})
