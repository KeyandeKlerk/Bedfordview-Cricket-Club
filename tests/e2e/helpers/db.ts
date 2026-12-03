/**
 * Database access for e2e fixtures: the same clients the integration suite uses (anon key + persona password
 * sign-in, or the local service role for operator-only state such as entitlements). Fixtures are created through
 * lib/db so they obey every RPC rule; specs never mutate seeded rows they don't own.
 */
export { anonDb, serviceDb, signInAs } from '../../integration/helpers'
import { serviceDb } from '../../integration/helpers'

/** Short unique suffix for fixture names (runs can repeat without a db reset). */
export const tag = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

/** Id of a seeded auth user by persona email (service role). */
export async function userIdOf(email: string): Promise<string> {
  const { data, error } = await serviceDb().auth.admin.listUsers({ perPage: 1000 })
  if (error) throw error
  const u = data.users.find((x) => x.email === email)
  if (!u) throw new Error(`no auth user ${email}`)
  return u.id
}
