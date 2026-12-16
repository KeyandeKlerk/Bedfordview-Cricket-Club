import { STATUS_LABELS, type SafeguardingStatus } from '@/lib/safeguarding'

const CLASS: Record<SafeguardingStatus, string> = {
  valid: 'badge-green', expiring: 'badge-gold', expired: 'badge-red', missing: 'badge-red',
}

/** Status as text AND colour (never colour alone). */
export default function StatusBadge({ status }: { status: SafeguardingStatus }) {
  return <span className={`badge ${CLASS[status]}`} data-testid="sg-status" data-status={status}>{STATUS_LABELS[status]}</span>
}
