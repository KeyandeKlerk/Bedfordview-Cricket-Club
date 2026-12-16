import { expect, it } from 'vitest'
import { teamRecord } from '../team-record'

const m = (result_type: string | null, winning_side: string | null, our_team_side = 'home') => ({ result_type, winning_side, our_team_side })

it('counts our wins and losses on either side, and the rest apart', () => {
  expect(teamRecord([m('win', 'home'), m('win', 'away', 'away'), m('loss', 'away'), m('tie', null), m('no_result', null), m(null, null)]))
    .toEqual({ played: 6, won: 2, lost: 1, other: 3 })
  expect(teamRecord([])).toEqual({ played: 0, won: 0, lost: 0, other: 0 })
})
