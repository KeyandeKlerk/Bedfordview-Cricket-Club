import { describe, expect, it } from 'vitest'
import { Collector } from '../collector'
import { Viewer } from '../viewer'

const target = { siteUrl: 'http://127.0.0.1:1', supabaseUrl: 'http://127.0.0.1:1', anonKey: 'A', serviceKey: 'S', ref: 'x' }

describe('Viewer moving to the next match', () => {
  it('ignores the old channel closing after a move', async () => {
    const c = new Collector()
    const statusFns: ((s: string) => void)[] = []
    const subscribe = ((_db: unknown, _id: string, _on: unknown, onStatus?: (s: string) => void) => {
      statusFns.push(onStatus!)
      return () => {}
    }) as never
    const reads = async () => {}
    const v = new Viewer('v1', target, c, false, { subscribe, refetch: reads })
    await v.watch('m1')
    statusFns[0]('SUBSCRIBED')
    await v.watch('m2')
    statusFns[0]('CLOSED') // the server acks the old channel's leave after the move
    statusFns[1]('SUBSCRIBED')
    expect(c.snapshot({ matches: 1, viewersPerMatch: 1, loopP95Ms: 0, baselineRttMs: 0 }).refusedConnections).toBe(0)
    statusFns[1]('CHANNEL_ERROR')
    expect(c.snapshot({ matches: 1, viewersPerMatch: 1, loopP95Ms: 0, baselineRttMs: 0 }).refusedConnections).toBe(1)
    await v.leave()
  })
})
