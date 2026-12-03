/** A demo deployment (P3-5): public persona logins, nightly reset. Server-side env only. */
export function isDemoDeployment(env: Record<string, string | undefined> = process.env): boolean {
  return env.DEPLOYMENT_KIND === 'demo'
}

/** Account invites/deletes are off on the demo: its admin login is public, and invites send email. */
export const DEMO_ACCOUNTS_DISABLED = 'Inviting and deleting accounts is turned off on the demo site.'
