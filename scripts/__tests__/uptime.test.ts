import { describe, expect, it } from 'vitest'
import * as U from '../lib/uptime.mjs'

const club = { slug: 'riverside', name: 'Riverside CC', domain: 'riverside.example.org' }
const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status })

describe('uptime', () => {
  it('probes the club host, defaulting to the Vercel project host', () => {
    expect(U.healthUrl(club)).toBe('https://riverside.example.org/api/health')
    expect(U.healthUrl({ slug: 'x' })).toBe('https://cc-x.vercel.app/api/health')
  })
  it('is up only for 200 with status ok', async () => {
    expect((await U.checkClub(club, { fetchImpl: reply(200, { status: 'ok' }) as never })).ok).toBe(true)
    const down = await U.checkClub(club, { fetchImpl: reply(503, { status: 'degraded', db: 'unreachable' }) as never })
    expect(down).toMatchObject({ ok: false, status: 503, detail: 'HTTP 503 (db unreachable)' })
    expect((await U.checkClub(club, { fetchImpl: reply(200, 'nope') as never })).ok).toBe(false)
  })
  it('reports network failures and timeouts without throwing', async () => {
    const boom = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }) }
    expect((await U.checkClub(club, { fetchImpl: boom as never })).detail).toBe('unreachable (ENOTFOUND)')
    const slow = async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }) }
    expect((await U.checkClub(club, { fetchImpl: slow as never, timeoutMs: 2000 })).detail).toBe('no answer within 2s')
  })
  it('retries a failure once and summarises per club', async () => {
    let n = 0
    const flaky = async () => (n++ === 0 ? new Response('{}', { status: 502 }) : new Response('{"status":"ok"}', { status: 200 }))
    const results = await U.checkFleet([club, { slug: 'dead' }], { fetchImpl: ((u: string) => (u.includes('cc-dead') ? reply(500, {})() : flaky())) as never })
    expect(results.map((r: { ok: boolean }) => r.ok)).toEqual([true, false])
    const s = U.summarize(results)
    expect(s.ok).toBe(false)
    expect(s.text).toMatch(/UP\s+riverside/)
    expect(s.text).toMatch(/DOWN\s+dead/)
    expect(s.text).toMatch(/1 of 2 club\(s\) DOWN: dead/)
    expect(U.summarize([results[0]]).ok).toBe(true)
  })
})
