// Membership renewal rules shared by the shop and the dashboard. Renewing = buying the membership again; payment
// extends from the current expiry (mark_order_paid), so renewing early loses no days.

/** A membership can be renewed this many days before it ends (reminders go out at 30 and 7 days). */
export const RENEW_WINDOW_DAYS = 60

const DAY = 86_400_000

/** Whole days until `validUntil` (rounded up; 0 once it has passed). */
export function daysLeft(validUntil: string | null | undefined, now = Date.now()): number | null {
  if (!validUntil) return null
  const ms = new Date(validUntil).getTime() - now
  return ms <= 0 ? 0 : Math.ceil(ms / DAY)
}

/** Whether an active membership is close enough to its end to offer renewal. */
export function canRenew(m: { status: string; valid_until: string | null } | null | undefined, now = Date.now()): boolean {
  if (!m || m.status !== 'active') return false
  const d = daysLeft(m.valid_until, now)
  return d !== null && d <= RENEW_WINDOW_DAYS
}
