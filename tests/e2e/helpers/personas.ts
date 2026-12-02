import path from 'node:path'

export const PERSONAS = ['admin', 'coach', 'scorer', 'shop', 'player', 'guardian'] as const
export type Persona = (typeof PERSONAS)[number]
export const PASSWORD = 'Password123!'

export const emailOf = (p: Persona) => `${p}@local.test`

/** storageState file written by auth.setup.ts (gitignored). */
export const authFile = (p: Persona) => path.join(__dirname, '..', '.auth', `${p}.json`)

/** For browser.newContext(): an explicitly empty session (contexts otherwise inherit the project's storageState). */
export const ANON_STATE = { cookies: [], origins: [] }
