// Where a notification links to, and its icon. Types are the ones the database creates (private.notify callers);
// private.notification_path() (email links) mirrors notificationLink — change both together.

type Data = Record<string, unknown>

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

export function notificationLink(type: string, data: Data | null | undefined): string | null {
  const d = data ?? {}
  if (type.startsWith('availability')) {
    const id = str(d.window_id)
    return id ? `/availability/${id}` : null
  }
  if (type.startsWith('selection')) {
    const id = str(d.match_id)
    return id ? `/selection/${id}` : null
  }
  if (type === 'match_completed') {
    const id = str(d.match_id)
    return id ? `/matches/${id}` : null
  }
  // Staff are sent to the orders list when a buyer uploads proof of payment.
  if (type === 'order_proof') return '/admin/orders'
  if (type.startsWith('order_')) {
    const id = str(d.order_id)
    return id ? `/club/shop/order/${id}` : null
  }
  if (type.startsWith('membership')) {
    const id = str(d.player_id)
    return id ? `/club/membership?for=${id}` : '/club/membership'
  }
  if (type === 'claim_reviewed') return '/dashboard'
  if (type === 'safeguarding_admin') return '/admin/safeguarding'
  if (type === 'safeguarding_expiring') return '/dashboard/safeguarding'
  return null
}

const ICONS: [prefix: string, icon: string][] = [
  ['availability_reminder', '⏰'],
  ['availability', '📅'],
  ['selection_removed', '🚫'],
  ['selection', '🏏'],
  ['match_completed', '🏆'],
  ['order_', '🛒'],
  ['membership', '⭐'],
  ['claim_reviewed', '🪪'],
  ['safeguarding', '🛡️'],
]

export function notificationIcon(type: string): string {
  return ICONS.find(([p]) => type.startsWith(p))?.[1] ?? '🔔'
}

/** Window event the notifications page fires after marking rows read, so the bell recounts at once. */
export const NOTIFICATIONS_READ_EVENT = 'notifications:read'
