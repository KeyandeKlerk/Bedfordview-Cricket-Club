import { parseArgs } from './args'

async function main() {
  const argv = process.argv.slice(2)
  if (argv[0] === '--probe-import') {
    const { createClient } = await import('@supabase/supabase-js')
    const { default: WebSocket } = await import('ws')
    const { subscribeMatch } = await import('@/lib/db/cricket')
    const db = createClient('http://127.0.0.1:1', 'x', { realtime: { transport: WebSocket as never } })
    console.log('imports ok', typeof subscribeMatch, typeof db.channel)
    return
  }
  console.log(parseArgs(argv))
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1) })
