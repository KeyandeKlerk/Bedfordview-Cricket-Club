import { afterEach, describe, expect, it, vi } from 'vitest'

describe('createBrowserDb', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules() })

  async function load() {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54321')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon')
    vi.resetModules()
    return (await import('../browser')).createBrowserDb
  }

  it('is_a_singleton_in_the_browser', async () => {
    vi.stubGlobal('window', {})
    const create = await load()
    expect(create()).toBe(create())
  })

  it('never_caches_a_shared_instance_on_the_server', async () => {
    const create = await load()
    expect(typeof window).toBe('undefined')
    expect(create()).not.toBe(create())
  })
})
