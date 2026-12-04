import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DELIVERIES, SQL_PATH, dismissalMatrix, loadLaws, renderSql } from '@/scripts/lib/laws-matrix.mjs'
import { computeInningsState, isBowlerWicket, isTeamWicket } from '../engine'
import { validateBall } from '../validators'
import { allowedDismissals, type WicketDelivery } from '../wicketBall'
import type { BallEvent, DismissalType, ExtrasType } from '../types'

/**
 * The app's dismissal rules against the Laws table (supabase/tests/fixtures/laws_dismissals.json), every cell. The
 * database is checked against the same table by the generated supabase/tests/database/041_laws_matrix.test.sql, so a
 * rule that differs between scorer and server fails one side or the other.
 */
type Cell = { dismissal: DismissalType; delivery: keyof typeof DELIVERIES; extras: ExtrasType | null; freeHit: boolean; allowed: boolean }
type Rule = { delivery: boolean; bowler_wicket: boolean; team_wicket: boolean; fielder_required: boolean }

const laws = loadLaws() as { dismissals: Record<DismissalType, Rule> }
const cells = dismissalMatrix(laws) as Cell[]

function ball(c: Pick<Cell, 'dismissal' | 'extras'>, withFielder: boolean): Partial<BallEvent> {
  return {
    extras_type: c.extras, extras_runs: c.extras ? 1 : 0, runs_off_bat: 0,
    noball_runs_type: c.extras === 'no_ball' ? 'bat' : null,
    dismissal_type: c.dismissal, dismissed_player_id: 'b1', fielder_id: withFielder ? 'f1' : null,
    batter_id: 'b1', non_striker_id: 'b2', bowler_id: 'bw',
  }
}

function stateWith(freeHit: boolean) {
  return { ...computeInningsState([], new Map()), nextBallIsFreeHit: freeHit }
}

const label = (c: Cell) => `${c.dismissal} off ${c.delivery}${c.freeHit ? ' (free hit)' : ''}`

describe('validateBall follows the Laws table', () => {
  for (const c of cells) {
    it(`${label(c)}: ${c.allowed ? 'allowed' : 'refused'}`, () => {
      const r = validateBall(ball(c, true), stateWith(c.freeHit), { overs_per_innings: 20, free_hit_on_no_ball: true })
      expect(r.valid).toBe(c.allowed)
    })
  }

  it('a match without free hits ignores the free-hit rule', () => {
    for (const c of cells.filter((x) => x.freeHit)) {
      const r = validateBall(ball(c, true), stateWith(true), { overs_per_innings: 20, free_hit_on_no_ball: false })
      const withoutFreeHit = cells.find((x) => x.dismissal === c.dismissal && x.delivery === c.delivery && !x.freeHit)!
      expect(r.valid, label(c)).toBe(withoutFreeHit.allowed)
    }
  })

  for (const [dismissal, rule] of Object.entries(laws.dismissals).filter(([, r]) => r.delivery)) {
    it(`${dismissal}: fielder ${rule.fielder_required ? 'required' : 'optional'}`, () => {
      const r = validateBall(ball({ dismissal: dismissal as DismissalType, extras: null }, false), stateWith(false),
        { overs_per_innings: 20, free_hit_on_no_ball: true })
      expect(r.valid).toBe(!rule.fielder_required)
    })
  }
})

describe('the wicket dialog offers exactly the allowed dismissals', () => {
  for (const delivery of ['legal', 'wide', 'no_ball'] as WicketDelivery[]) {
    for (const freeHit of [false, true]) {
      it(`${delivery}${freeHit ? ' (free hit)' : ''}`, () => {
        const expected = cells.filter((c) => c.delivery === delivery && c.freeHit === freeHit && c.allowed).map((c) => c.dismissal)
        expect([...allowedDismissals(delivery, freeHit)].sort()).toEqual([...expected].sort())
      })
    }
  }
})

describe('wicket credit follows the Laws table', () => {
  for (const [dismissal, rule] of Object.entries(laws.dismissals)) {
    it(dismissal, () => {
      expect({ bowler: isBowlerWicket(dismissal as DismissalType), team: isTeamWicket(dismissal as DismissalType) })
        .toEqual({ bowler: rule.bowler_wicket, team: rule.team_wicket })
    })
  }
})

describe('the database test is generated from the same table', () => {
  it('041_laws_matrix.test.sql is up to date (run node scripts/gen-laws-tests.mjs)', () => {
    expect(readFileSync(SQL_PATH, 'utf8')).toBe(renderSql(laws))
  })
})
