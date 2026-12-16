import { describe, it, expect } from 'vitest'
import { buildPlayerRows, countStatuses, effectiveResponse } from '../rows'
import type { AvailabilityResponse } from '../types'

const players = [
  { id: 'a', first_name: 'Ann', last_name: 'One' },
  { id: 'b', first_name: 'Bob', last_name: 'Two' },
  { id: 'c', first_name: 'Cy', last_name: 'Three' },
  { id: 'd', first_name: 'Di', last_name: 'Four' },
]

function resp(player_id: string, status: AvailabilityResponse['status']): AvailabilityResponse {
  return { player_id, status } as unknown as AvailabilityResponse
}

describe('availability detail rows', () => {
  it('defaults missing responses to no_response and sorts available, tentative, no_response, unavailable', () => {
    const { sortedRows } = buildPlayerRows(players, [resp('a', 'unavailable'), resp('c', 'available'), resp('d', 'tentative')])
    expect(sortedRows.map(r => [r.player.id, r.status])).toEqual([
      ['c', 'available'],
      ['d', 'tentative'],
      ['b', 'no_response'],
      ['a', 'unavailable'],
    ])
  })

  it('counts each status', () => {
    const { playerRows } = buildPlayerRows(players, [resp('a', 'available'), resp('b', 'available')])
    expect(countStatuses(playerRows)).toEqual({ available: 2, unavailable: 0, tentative: 0, no_response: 2 })
  })

  it('uses the per-match answer, else the whole-window one', () => {
    const whole = { ...resp('a', 'available'), match_id: null } as AvailabilityResponse
    const sun = { ...resp('a', 'unavailable'), match_id: 'sun' } as AvailabilityResponse
    expect(effectiveResponse([whole, sun], 'a', 'sun')?.status).toBe('unavailable')
    expect(effectiveResponse([whole, sun], 'a', 'sat')?.status).toBe('available')
    expect(effectiveResponse([sun], 'a', 'sat')).toBeNull()
    expect(effectiveResponse([sun], 'a', null)).toBeNull()
    expect(buildPlayerRows(players, [whole, sun], 'sun').sortedRows.find(r => r.player.id === 'a')?.status).toBe('unavailable')
  })
})
