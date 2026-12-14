import { useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { cancelOrder, fulfilOrder, refundOrder, type AdminOrder as Order } from '@/lib/db/commerce'
import { ACTION_COPY, actionsFor, type OrderAction } from '../_lib/orders'
import { MarkPaidForm } from './MarkPaidForm'

/** Order transition buttons with an inline confirm step (reference / reason) instead of dialogs. */
export function OrderActions({ order, isAdmin, readOnly, onDone, onError, variant }: {
  order: Order; isAdmin: boolean; readOnly: boolean; variant: 'row' | 'card'
  onDone: (id: string) => void; onError: (msg: string) => void
}) {
  const [pending, setPending] = useState<OrderAction | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const cls = variant === 'row' ? 'action-btn' : 'ord-card-action-btn'
  const actions = actionsFor(order.status, isAdmin)
  if (actions.length === 0) return null
  const hint = readOnly ? READ_ONLY_HINT : undefined

  async function run(action: OrderAction) {
    setBusy(true)
    try {
      const db = createBrowserDb()
      if (action === 'fulfil') await fulfilOrder(db, order.id)
      else if (action === 'cancel') await cancelOrder(db, order.id, text.trim())
      else await refundOrder(db, order.id, text.trim())
      setPending(null); setText('')
      onDone(order.id)
    } catch (e) { onError(toDbError(e).message) }
    setBusy(false)
  }

  if (pending === 'pay') {
    return <MarkPaidForm order={order} readOnly={readOnly} variant={variant} onCancel={() => setPending(null)} onDone={onDone} onError={onError} />
  }

  if (pending) {
    const copy = ACTION_COPY[pending]
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        {copy.field && (
          <input
            className="date-input"
            aria-label={copy.prompt}
            placeholder={copy.field}
            value={text}
            onChange={e => setText(e.target.value)}
            style={{ minWidth: 140 }}
          />
        )}
        <button className={`${cls} ${pending === 'fulfil' ? 'fulfill' : 'cancel'}`} onClick={() => run(pending)} disabled={busy || readOnly} title={hint}>
          {busy ? '...' : copy.confirm}
        </button>
        <button className={cls} onClick={() => { setPending(null); setText('') }} disabled={busy}>Back</button>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {actions.map(a => (
        <button
          key={a}
          className={`${cls} ${a === 'pay' ? 'pay' : a === 'fulfil' ? 'fulfill' : 'cancel'}`}
          onClick={() => setPending(a)}
          disabled={readOnly}
          title={hint}
        >
          {ACTION_COPY[a].label}
        </button>
      ))}
    </div>
  )
}
