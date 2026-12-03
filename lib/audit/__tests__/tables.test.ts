import { describe, expect, it } from 'vitest'
import { AUDITED_TABLES } from '../tables'

describe('AUDITED_TABLES', () => {
  it('is_sorted_unique_and_covers_the_tables_the_audit_page_filters_on', () => {
    expect([...AUDITED_TABLES]).toEqual([...new Set(AUDITED_TABLES)].sort())
    expect(AUDITED_TABLES).toEqual(expect.arrayContaining(['players', 'user_roles', 'orders', 'articles', 'club_settings']))
  })
})
