'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { confirmSelection, submitAvailability, submitMatchAvailability, type AvailabilityStatus } from '@/lib/db/availability'
import { toDbError } from '@/lib/db/errors'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import type { AvailabilityTodo, SelectionTodo } from '@/lib/my-club'
import Icon from '@/components/ui/Icon'
import s from './my-club.module.css'

export type TodoWindowGroup = { windowId: string; title: string; deadlineLabel: string; items: AvailabilityTodo[] }
export type TodoLink = { key: string; href: string; title: string; detail: string; testId?: string }

const ANSWERS: { status: AvailabilityStatus; label: string }[] = [
  { status: 'available', label: 'Yes' },
  { status: 'tentative', label: 'Maybe' },
  { status: 'unavailable', label: 'No' },
]

/**
 * "To do" (redesign §4.3): availability answered in place (the same RPCs as /availability/[windowId]), selections
 * confirmed in place (withdrawing needs a reason, so that opens the selection page), then links for the rest.
 */
export default function TodoList({ windows, selections, links }: { windows: TodoWindowGroup[]; selections: SelectionTodo[]; links: TodoLink[] }) {
  const router = useRouter()
  const { readOnly } = useClubStatus()
  const [done, setDone] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)

  async function run(key: string, label: string, write: () => Promise<void>) {
    setBusy(key); setError(null)
    try {
      await write()
      setDone((d) => ({ ...d, [key]: label }))
      router.refresh()
    } catch (e) {
      setError({ key, message: toDbError(e).message })
    } finally {
      setBusy(null)
    }
  }
  const answer = (t: AvailabilityTodo, status: AvailabilityStatus, label: string) => run(t.key, label, () => {
    const db = createBrowserDb()
    return t.matchId ? submitMatchAvailability(db, t.windowId, t.playerId, t.matchId, status) : submitAvailability(db, t.windowId, t.playerId, status)
  })

  const nothing = windows.length === 0 && selections.length === 0 && links.length === 0
  if (nothing) return <p className={s.empty}><Icon name="check" size={20} /> Nothing to do right now.</p>

  return (
    <div className={s.todo}>
      {windows.map((g) => (
        <div key={g.windowId} className={s.card}>
          <Link href={`/availability/${g.windowId}`} className={s.cardHead}>
            <span><span className={s.cardTitle}>{g.title}</span><span className={s.cardSub}>Availability · answer by {g.deadlineLabel}</span></span>
            <Icon name="chevron-right" size={20} />
          </Link>
          <ul className={s.items}>
            {g.items.map((t) => (
              <li key={t.key} className={s.item}>
                <div className={s.itemText}>
                  <span className={s.itemTitle}>{t.forName ? `${t.forName}: ` : ''}{t.matchId ? t.title : 'Are you available?'}</span>
                  {t.matchId && <span className={s.itemSub}>{t.detail}</span>}
                </div>
                {done[t.key] ? (
                  <span className={s.saved} role="status"><Icon name="check" size={16} /> {done[t.key]}</span>
                ) : (
                  <div className={s.answers} role="group" aria-label={`${t.forName ? `${t.forName}, ` : ''}${t.title}`}>
                    {ANSWERS.map((a) => (
                      <button key={a.status} type="button" className={s.answer} disabled={readOnly || busy === t.key} title={readOnly ? READ_ONLY_HINT : undefined}
                        onClick={() => answer(t, a.status, a.label)}>{a.label}</button>
                    ))}
                  </div>
                )}
                {error?.key === t.key && <p className={s.error} role="alert">{error.message}</p>}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {selections.length > 0 && (
        <div className={s.card}>
          <ul className={s.items}>
            {selections.map((t) => (
              <li key={t.key} className={s.item}>
                <div className={s.itemText}>
                  <span className={s.itemTitle}>{t.forName ? `${t.forName}: ` : ''}{t.title}</span>
                  <span className={s.itemSub}>{t.detail}</span>
                </div>
                {done[t.key] ? (
                  <span className={s.saved} role="status"><Icon name="check" size={16} /> Confirmed</span>
                ) : (
                  <div className={s.answers}>
                    <button type="button" className={`${s.answer} ${s.primary}`} disabled={readOnly || busy === t.key} title={readOnly ? READ_ONLY_HINT : undefined}
                      onClick={() => run(t.key, 'Confirmed', () => confirmSelection(createBrowserDb(), t.matchId, t.playerId))}>Confirm</button>
                    <Link href={`/selection/${t.matchId}`} className={s.answer}>Can&apos;t play</Link>
                  </div>
                )}
                {error?.key === t.key && <p className={s.error} role="alert">{error.message}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {links.length > 0 && (
        <ul className={`${s.card} ${s.items}`}>
          {links.map((l) => (
            <li key={l.key}>
              <Link href={l.href} className={s.linkRow} data-testid={l.testId}>
                <span className={s.itemText}><span className={s.itemTitle}>{l.title}</span><span className={s.itemSub}>{l.detail}</span></span>
                <Icon name="chevron-right" size={20} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
