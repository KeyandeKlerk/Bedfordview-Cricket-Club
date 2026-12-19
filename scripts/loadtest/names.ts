/**
 * The exact names a run generates. Cleanup only ever touches objects that match these (or that the run file lists),
 * so a real team called "Load testers" is never at risk.
 */
export const PREFIX = 'Load test'
export const EMAIL_PREFIX = 'loadtest+'
export const EMAIL_DOMAIN = '@example.invalid'

const RUN_ID = '[0-9a-f]{8}'
export const teamName = (runId: string) => `${PREFIX} ${runId}`
export const opponentName = (runId: string) => `${PREFIX} XI ${runId}`
export const playerLastName = (runId: string) => `${PREFIX} ${runId}`
export const scorerEmail = (runId: string, i: number) => `${EMAIL_PREFIX}${runId}-${i}${EMAIL_DOMAIN}`

export const isRunTeamName = (s: string) => new RegExp(`^${PREFIX} ${RUN_ID}$`).test(s)
export const isRunOpponentName = (s: string) => new RegExp(`^${PREFIX} XI ${RUN_ID}$`).test(s)
export const isRunPlayerLastName = (s: string) => new RegExp(`^${PREFIX} ${RUN_ID}$`).test(s)
export const isRunEmail = (s: string) => new RegExp(`^loadtest\\+${RUN_ID}-\\d+@example\\.invalid$`).test(s)
