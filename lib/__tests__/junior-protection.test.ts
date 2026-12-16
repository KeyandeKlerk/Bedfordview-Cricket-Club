import { expect, it } from 'vitest'
import { juniorListsShown } from '../junior-protection'

it('lists of children by team or league: shown while protection is off, else to coaches and admins only', () => {
  expect(juniorListsShown('full', [])).toBe(true)
  for (const level of ['first_name_initial', 'hidden']) {
    expect(juniorListsShown(level, [])).toBe(false)
    expect(juniorListsShown(level, ['scorer', 'shop'])).toBe(false)
    expect(juniorListsShown(level, ['coach'])).toBe(true)
    expect(juniorListsShown(level, ['admin'])).toBe(true)
  }
  expect(juniorListsShown(undefined, [])).toBe(false) // settings not readable: the careful answer
})
