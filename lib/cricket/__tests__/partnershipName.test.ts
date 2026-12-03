import { describe, expect, it } from 'vitest'
import { partnershipName } from '../partnerships'

describe('partnershipName', () => {
  it('abbreviates the first name of a club player', () => {
    expect(partnershipName('Andrew Griesel', true)).toBe('A Griesel')
    expect(partnershipName('Andrew van der Merwe', true)).toBe('A van der Merwe')
  })
  it('shows opposition names as given (no "N Player 1")', () => {
    expect(partnershipName('Nathan Player 1', false)).toBe('Nathan Player 1')
    expect(partnershipName('Opp Player 3', false)).toBe('Opp Player 3')
    expect(partnershipName('Smith', false)).toBe('Smith')
  })
  it('leaves single names and already-shortened club names alone', () => {
    expect(partnershipName('Madonsela', true)).toBe('Madonsela')
    expect(partnershipName('J Smith', true)).toBe('J Smith')
    expect(partnershipName('Jack S', true)).toBe('Jack S')
  })
})
