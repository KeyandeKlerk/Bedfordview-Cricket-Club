import { execSync } from 'node:child_process'

/** Port of the Next.js server the e2e suite drives (kept off :3000 so it never collides with `npm run dev`). */
export const E2E_PORT = 3100
export const BASE_URL = `http://localhost:${E2E_PORT}`

export type LocalStack = { url: string; anonKey: string; serviceKey: string; mailpitUrl: string }

let cached: LocalStack | undefined

/**
 * Local Supabase endpoints/keys: explicit env first (CI exports them), else `supabase status -o env`.
 * The suite only ever targets the local stack.
 */
export function localStack(): LocalStack {
  if (cached) return cached
  const m = new Map<string, string>()
  const fromEnv = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    mailpitUrl: process.env.MAILPIT_URL ?? process.env.INBUCKET_URL,
  }
  if (!fromEnv.url || !fromEnv.anonKey || !fromEnv.serviceKey || !fromEnv.mailpitUrl) {
    const out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    for (const line of out.split('\n')) {
      const x = line.match(/^([A-Z_0-9]+)="?(.*?)"?$/)
      if (x) m.set(x[1], x[2])
    }
  }
  const stack = {
    url: fromEnv.url ?? m.get('API_URL'),
    anonKey: fromEnv.anonKey ?? m.get('ANON_KEY'),
    serviceKey: fromEnv.serviceKey ?? m.get('SERVICE_ROLE_KEY'),
    mailpitUrl: fromEnv.mailpitUrl ?? m.get('MAILPIT_URL') ?? m.get('INBUCKET_URL'),
  }
  if (!stack.url || !stack.anonKey || !stack.serviceKey || !stack.mailpitUrl) {
    throw new Error('Local Supabase is not running — `npm run db:start && npm run db:reset` first.')
  }
  return (cached = stack as LocalStack)
}
