import { NextRequest, NextResponse } from 'next/server'
import { createServerDb } from '@/lib/supabase/server'
import { requireCapability } from '@/lib/db/session'
import { isDbError, toDbError } from '@/lib/db/errors'
import { ordersCsvRows } from '@/lib/db/commerce'
import { formatCsvRow, withCsvBom } from '@/lib/csv'

export const dynamic = 'force-dynamic'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const HEADERS = ['Reference', 'Created', 'Status', 'Customer', 'Email', 'Phone', 'Shipping address', 'Total', 'Payment ref', 'Items']

/** Shop/admin orders CSV for `created_at` between `from` and `to` (inclusive dates, YYYY-MM-DD). Runs as the signed-in user. */
export async function GET(req: NextRequest) {
  const db = await createServerDb()
  try {
    await requireCapability(db, 'shop')
  } catch (e) {
    if (isDbError(e, 'NOT_AUTHENTICATED')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (isDbError(e, 'FORBIDDEN')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    console.error('orders export auth failed', e)
    return NextResponse.json({ error: 'An internal error occurred.' }, { status: 500 })
  }

  const params = new URL(req.url).searchParams
  const from = params.get('from') || '1970-01-01'
  const to = params.get('to') || new Date().toISOString().slice(0, 10)
  if (!DATE.test(from) || !DATE.test(to) || from > to) {
    return NextResponse.json({ error: 'from and to must be dates (YYYY-MM-DD) with from on or before to.' }, { status: 400 })
  }

  try {
    const rows = await ordersCsvRows(db, { from, to })
    const csv = [
      formatCsvRow(HEADERS),
      ...rows.map((r) => formatCsvRow([
        r.reference, r.created, r.status, r.customer, r.email, r.phone, r.shipping_address, r.total, r.payment_ref, r.items,
      ])),
    ].join('\n')
    return new NextResponse(withCsvBom(csv), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="orders-${from}-to-${to}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    console.error('orders export failed', e)
    return NextResponse.json({ error: toDbError(e).message }, { status: 500 })
  }
}
