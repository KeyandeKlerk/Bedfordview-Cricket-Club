import { describe, expect, it } from 'vitest'
import { fixtureShareText, formatWhen, oversText, resultShareText, selectionShareText, whatsappUrl } from '../text'

const ctx = { clubShortName: 'BCC', siteOrigin: 'https://club.example.com', timezone: 'Africa/Johannesburg' }
const m = { id: 'm1', match_date: '2026-12-20T11:00:00Z', opponent: 'Wanderers', ground: 'Main Oval', competition: 'Premier League' }

describe('formatWhen', () => {
  it('writes the club zone, not the device zone', () => {
    expect(formatWhen('2026-12-20T11:00:00Z', 'Africa/Johannesburg')).toEqual({ date: 'Sun 20 Dec 2026', time: '13:00' })
    expect(formatWhen('2026-12-20T23:30:00Z', 'Africa/Johannesburg').date).toBe('Mon 21 Dec 2026')
  })
  it('falls back to UTC for a bad zone', () => {
    expect(formatWhen('2026-12-20T11:00:00Z', 'Not/AZone').time).toBe('11:00')
  })
})

describe('fixtureShareText', () => {
  it('has date, time, opponent, ground and link', () => {
    expect(fixtureShareText(m, ctx)).toBe(
      '🏏 BCC vs Wanderers\n📅 Sun 20 Dec 2026, 13:00\n📍 Main Oval\n🏆 Premier League\nhttps://club.example.com/matches/m1')
  })
  it('skips missing ground and competition', () => {
    expect(fixtureShareText({ ...m, ground: null, competition: undefined }, ctx)).not.toMatch(/📍|🏆/)
  })
})

describe('selectionShareText', () => {
  const entries = [
    { name: 'B Jones', role: 'player', position: 2 },
    { name: 'A Smith', role: 'player', position: 1 },
    { name: null, role: 'player', position: 3 },
    { name: 'C Twelve', role: '12th_man', position: null },
    { name: 'D Reserve', role: 'reserve', position: null },
  ]
  it('lists the XI by position, counts hidden players and never invents names', () => {
    const t = selectionShareText(m, entries, ctx)
    expect(t).toContain('Playing XI:\n1. A Smith\n2. B Jones\n+ 1 more')
    expect(t).toContain('12th man: C Twelve')
    expect(t).toContain('Reserves: D Reserve')
    expect(t.endsWith('https://club.example.com/matches/m1')).toBe(true)
  })
})

describe('resultShareText', () => {
  it('shows each innings with our short name and the result', () => {
    const t = resultShareText({ ...m, resultText: 'BCC won by 5 wickets', ourSide: 'home' }, [
      { side: 'away', runs: 141, wickets: 8, balls: 120 },
      { side: 'home', runs: 142, wickets: 5, balls: 112 },
    ], ctx)
    expect(t).toBe('🏏 BCC vs Wanderers\nWanderers: 141/8 (20.0 ov)\nBCC: 142/5 (18.4 ov)\n✅ BCC won by 5 wickets\nhttps://club.example.com/matches/m1')
    expect(oversText(7)).toBe('1.1')
  })
})

describe('a result entered by hand', () => {
  it('shares the two scores as typed, or only the result', () => {
    const hand = { ...m, resultText: 'BCC won by 1 run', ourSide: 'home' as const }
    expect(resultShareText({ ...hand, ourScore: '150/6 (20)', theirScore: '149' }, [], ctx)).toContain('BCC: 150/6 (20)\nWanderers: 149\n✅ BCC won by 1 run')
    expect(resultShareText(hand, [], ctx)).not.toContain('BCC: ')
  })
})

describe('whatsappUrl', () => {
  it('url-encodes the text into wa.me', () => {
    const u = whatsappUrl('a b\nc&d')
    expect(u).toBe('https://wa.me/?text=a%20b%0Ac%26d')
  })
})
