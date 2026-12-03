// Outstanding-fees report (P4-4): labels and the CSV export (formula-injection guard + BOM via lib/csv).
import { formatCsvRow, withCsvBom } from '@/lib/csv'
import type { OutstandingFee, OutstandingStatus } from '@/lib/db/commerce'

export const OUTSTANDING_LABEL: Record<OutstandingStatus, string> = {
  unpaid: 'Order awaiting payment',
  none: 'No membership',
  expired: 'Membership ended',
  expiring: 'Ends within 30 days',
}

const date = (v: string | null) => (v ? v.slice(0, 10) : '')

export function outstandingFeesCsv(rows: OutstandingFee[]): string {
  const header = ['First name', 'Last name', 'Junior', 'Status', 'Tier', 'Membership ends', 'Order reference', 'Amount', 'Ordered on']
  const lines = rows.map((r) => formatCsvRow([
    r.first_name, r.last_name, r.is_junior ? 'yes' : 'no',
    OUTSTANDING_LABEL[r.status], r.tier ?? '', date(r.valid_until),
    r.order_reference ?? '', r.amount_cents == null ? '' : (r.amount_cents / 100).toFixed(2), date(r.order_created_at),
  ]))
  return withCsvBom([formatCsvRow(header), ...lines].join('\r\n') + '\r\n')
}
