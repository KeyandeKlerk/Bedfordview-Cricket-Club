import type { Database } from '@/lib/database.types'
import { unwrap } from './errors'
import type { Db } from './types'

export type AuditEvent = Database['public']['Views']['audit_events']['Row']

export type AuditFilters = {
  table_name?: string
  record_id?: string
  actor?: string
  from_ts?: string
  to_ts?: string
  page_size?: number
  /** Cursor: the last `id` of the previous page. */
  before_id?: number
}

/** Admin only (FORBIDDEN otherwise). Newest first; page with `before_id`. */
export async function listAuditEvents(db: Db, filters: AuditFilters = {}): Promise<AuditEvent[]> {
  return unwrap(await db.rpc('list_audit_events', filters)) as AuditEvent[]
}
