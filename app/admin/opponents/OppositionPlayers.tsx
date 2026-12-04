'use client'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toDbError } from '@/lib/db/errors'
import {
  listOppositionPlayers, renameOppositionPlayer, setOppositionPlayerArchived, type OppositionPlayerOption,
} from '@/lib/db/cricket'

type Entry = OppositionPlayerOption & { archived: boolean }

/**
 * One opponent's player list (admin): rename (first name + surname), remove (archive) and restore. Entries are created
 * by the scorer's setup; past scorecards keep the name used on the day.
 */
export default function OppositionPlayers({ opponentId, readOnly, onActiveCount }: {
  opponentId: string
  readOnly: boolean
  onActiveCount: (n: number) => void
}) {
  const [confirmDialog, confirm] = useConfirm()
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { first: string; last: string }>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fetchEntries = () => listOppositionPlayers(createBrowserDb(), opponentId, { includeArchived: true })
  function apply(rows: Entry[]) {
    setEntries(rows)
    setDrafts(Object.fromEntries(rows.map(r => [r.id, { first: r.firstName, last: r.lastName }])))
    onActiveCount(rows.filter(r => !r.archived).length)
  }
  async function reload() { apply(await fetchEntries()) }

  useEffect(() => {
    fetchEntries().then(apply, e => setError(toDbError(e).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per opened opponent
  }, [opponentId])

  async function run(id: string, action: () => Promise<void>) {
    setBusy(id); setError(null)
    try { await action(); await reload() } catch (e) { setError(toDbError(e).message) }
    setBusy(null)
  }

  async function save(e: Entry) {
    const d = drafts[e.id]
    if (!d?.first.trim() || !d.last.trim()) { setError('A first name and a surname are both needed.'); return }
    await run(e.id, () => renameOppositionPlayer(createBrowserDb(), e.id, d.first.trim(), d.last.trim()))
  }

  async function remove(e: Entry) {
    if (!(await confirm({
      message: `Remove ${e.name} from this list? They stay on past scorecards and can be restored.`,
      confirmLabel: 'Remove', danger: true,
    }))) return
    await run(e.id, () => setOppositionPlayerArchived(createBrowserDb(), e.id, true))
  }

  const active = entries?.filter(e => !e.archived) ?? []
  const removed = entries?.filter(e => e.archived) ?? []
  const disabled = (id: string) => readOnly || busy === id

  return (
    <div data-testid={`opposition-players-${opponentId}`} style={{ padding: '8px 0 16px' }}>
      {confirmDialog}
      {error && <p role="alert" style={{ color: 'var(--red)', fontSize: 13, marginBottom: 8 }}>{error}</p>}
      {entries === null ? (
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</p>
      ) : entries.length === 0 ? (
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>No players yet. They are added when a scorer enters this club&apos;s XI.</p>
      ) : (
        <>
          {active.map(e => (
            <div key={e.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              <input style={inputStyle} aria-label={`First name of ${e.name}`} value={drafts[e.id]?.first ?? ''}
                onChange={ev => setDrafts(p => ({ ...p, [e.id]: { ...p[e.id], first: ev.target.value } }))} disabled={readOnly} />
              <input style={inputStyle} aria-label={`Surname of ${e.name}`} value={drafts[e.id]?.last ?? ''}
                onChange={ev => setDrafts(p => ({ ...p, [e.id]: { ...p[e.id], last: ev.target.value } }))} disabled={readOnly} />
              <span style={{ color: 'var(--muted)', fontSize: 12, minWidth: 120 }}>
                {e.matches} {e.matches === 1 ? 'match' : 'matches'}{e.lastPlayed ? ` · last ${new Date(e.lastPlayed).toLocaleDateString()}` : ''}
              </span>
              <button className="btn btn-ghost" aria-label={`Save ${e.name}`} onClick={() => save(e)} disabled={disabled(e.id)}
                title={readOnly ? READ_ONLY_HINT : undefined} style={smallBtn}>Save</button>
              <button className="btn btn-ghost" aria-label={`Remove ${e.name}`} onClick={() => remove(e)} disabled={disabled(e.id)}
                title={readOnly ? READ_ONLY_HINT : undefined} style={{ ...smallBtn, color: 'var(--red)' }}>Remove</button>
            </div>
          ))}
          {removed.length > 0 && (
            <>
              <p style={{ fontSize: 12, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '14px 0 6px' }}>Removed</p>
              {removed.map(e => (
                <div key={e.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0', opacity: 0.7 }}>
                  <span style={{ flex: 1 }}>{e.name}</span>
                  <button className="btn btn-ghost" aria-label={`Restore ${e.name}`} disabled={disabled(e.id)}
                    title={readOnly ? READ_ONLY_HINT : undefined} style={smallBtn}
                    onClick={() => run(e.id, () => setOppositionPlayerArchived(createBrowserDb(), e.id, false))}>Restore</button>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  flex: '1 1 120px', minWidth: 0, padding: '6px 10px',
  background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text)', fontSize: 14,
}
const smallBtn: React.CSSProperties = { fontSize: 12, padding: '4px 10px' }
