import { describe, expect, it } from 'vitest'
import { parseArgs } from '../args'
import { preflight, resolveTarget, type Target } from '../target'

const args = parseArgs(['--target', 'https://club.test', '--ref', 'abcref', '--plan', 'free', '--compute', 'nano'])
const keysJson = JSON.stringify([
  { name: 'anon', id: 'anon', api_key: 'ANON' }, { name: 'service_role', id: 'service_role', api_key: 'SERVICE' },
])
const page = (host: string) => async () => new Response(`<html><script>var u="https://${host}"</script></html>`)

describe('resolveTarget', () => {
  it('refuses without the confirmation', async () => {
    await expect(resolveTarget(args, { env: {}, exec: async () => keysJson, fetch: page('abcref.supabase.co') }))
      .rejects.toThrow('Set LOADTEST_CONFIRM=abcref')
  })
  it('reads keys from the CLI and checks the site uses the project', async () => {
    const t = await resolveTarget(args, { env: { LOADTEST_CONFIRM: 'abcref' }, exec: async () => keysJson, fetch: page('abcref.supabase.co') })
    expect(t).toEqual({ siteUrl: 'https://club.test', supabaseUrl: 'https://abcref.supabase.co', anonKey: 'ANON', serviceKey: 'SERVICE', ref: 'abcref' })
  })
  it('uses env overrides without the CLI', async () => {
    const env = { LOADTEST_CONFIRM: 'abcref', LOADTEST_SUPABASE_URL: 'http://127.0.0.1:54321', LOADTEST_ANON_KEY: 'A', LOADTEST_SERVICE_ROLE_KEY: 'S' }
    const t = await resolveTarget(args, { env, exec: async () => { throw new Error('no CLI') }, fetch: page('127.0.0.1:54321') })
    expect(t.supabaseUrl).toBe('http://127.0.0.1:54321')
    expect(t.anonKey).toBe('A')
  })
  it('refuses when the page references another project', async () => {
    await expect(resolveTarget(args, { env: { LOADTEST_CONFIRM: 'abcref' }, exec: async () => keysJson, fetch: page('other.supabase.co') }))
      .rejects.toThrow('https://club.test does not use https://abcref.supabase.co')
  })
  it('finds the project in a script chunk when the page itself does not name it', async () => {
    const fetch = async (u: string | URL | Request) => String(u).endsWith('/matches')
      ? new Response('<script src="/_next/static/chunks/a.js"></script>')
      : new Response('x="https://abcref.supabase.co"')
    const t = await resolveTarget(args, { env: { LOADTEST_CONFIRM: 'abcref' }, exec: async () => keysJson, fetch: fetch as typeof globalThis.fetch })
    expect(t.ref).toBe('abcref')
  })
})

describe('preflight', () => {
  const t: Target = { siteUrl: 'https://club.test', supabaseUrl: 'https://abcref.supabase.co', anonKey: 'A', serviceKey: 'S', ref: 'abcref' }
  it('refuses when the open-file limit is too low', async () => {
    await expect(preflight(t, 2000, { exec: async () => '1024\n' })).rejects.toThrow('ulimit -n 2256')
  })
  it('passes with enough open files', async () => {
    await expect(preflight(t, 100, { exec: async () => 'unlimited\n' })).resolves.toBeUndefined()
  })
})

describe('baselineRtt', () => {
  it('times a small health check and refuses a failing one', async () => {
    const { baselineRtt } = await import('../health')
    const t = { siteUrl: 'https://club.test', supabaseUrl: 'https://abcref.supabase.co', anonKey: 'A', serviceKey: 'S', ref: 'abcref' }
    const urls: string[] = []
    const okFetch = (async (u: string) => { urls.push(String(u)); return new Response('{}') }) as unknown as typeof fetch
    expect(await baselineRtt(t, okFetch)).toBeGreaterThanOrEqual(0)
    expect(urls.every(u => u === 'https://abcref.supabase.co/auth/v1/health')).toBe(true)
    const bad = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch
    await expect(baselineRtt(t, bad)).rejects.toThrow(/health/)
  })
})
