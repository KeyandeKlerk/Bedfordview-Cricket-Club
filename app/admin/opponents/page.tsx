'use client'
import { Fragment, useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toDbError } from '@/lib/db/errors'
import { createOpponent, deleteOpponent, listOpponents, updateOpponent } from '@/lib/db/club'
import { countOppositionPlayers } from '@/lib/db/cricket'
import OppositionPlayers from './OppositionPlayers'

interface Opponent {
  id: string
  canonical_name: string
  short_name: string | null
  aliases: string[]
}

export default function AdminOpponentsPage() {
  const [confirmDialog, confirm] = useConfirm()
  const [opponents, setOpponents] = useState<Opponent[]>([])
  const [loading, setLoading]     = useState(true)
  const [editId, setEditId]       = useState<string | null>(null)
  const [form, setForm]           = useState({ canonical_name: '', short_name: '', aliases: '' })
  const [saving, setSaving]       = useState(false)
  const [error, setError]         = useState<string | null>(null)
  const [playerCounts, setPlayerCounts] = useState<Record<string, number>>({})
  const [openPlayers, setOpenPlayers] = useState<string | null>(null)
  const { readOnly } = useClubStatus()

  useEffect(() => {
    const db = createBrowserDb()
    listOpponents(db).then(setOpponents).catch(e => setError(toDbError(e).message)).finally(() => setLoading(false))
    countOppositionPlayers(db).then(setPlayerCounts).catch(() => undefined)
  }, [])

  function startEdit(o: Opponent | null) {
    if (!o) {
      setForm({ canonical_name: '', short_name: '', aliases: '' })
      setEditId('new')
    } else {
      setForm({ canonical_name: o.canonical_name, short_name: o.short_name ?? '', aliases: o.aliases.join(', ') })
      setEditId(o.id)
    }
    setError(null)
  }

  async function handleSave() {
    if (!form.canonical_name.trim()) { setError('Name is required.'); return }
    setSaving(true); setError(null)
    const payload = {
      canonical_name: form.canonical_name.trim(),
      short_name: form.short_name.trim() || null,
      aliases: form.aliases.split(',').map(s => s.trim()).filter(Boolean),
    }
    const db = createBrowserDb()
    try {
      if (editId === 'new') {
        const data = await createOpponent(db, payload)
        setOpponents(prev => [...prev, data].sort((a, b) => a.canonical_name.localeCompare(b.canonical_name)))
      } else {
        await updateOpponent(db, editId!, payload)
        setOpponents(prev => prev.map(o => o.id === editId ? { ...o, ...payload } : o))
      }
      setEditId(null)
    } catch (e) { setError(toDbError(e).message) }
    setSaving(false)
  }

  async function handleDelete(id: string) {
    if (!(await confirm({ message: 'Delete this opponent? This cannot be undone if matches reference it.', confirmLabel: 'Delete', danger: true }))) return
    try {
      await deleteOpponent(createBrowserDb(), id)
      setOpponents(prev => prev.filter(o => o.id !== id))
    } catch (e) { setError(toDbError(e).message) }
  }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      {confirmDialog}
      <div className="page-hero">
        <div className="container">
          <div className="section-label">Admin</div>
          <h1>Opponents</h1>
        </div>
      </div>

      <div className="container" style={{ paddingTop: 32, maxWidth: 720 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
          <button className="btn btn-primary" onClick={() => startEdit(null)} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>+ Add Opponent</button>
        </div>

        {editId && (
          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 4, padding: 24, marginBottom: 24 }}>
            <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 800, textTransform: 'uppercase', marginBottom: 16 }}>
              {editId === 'new' ? 'New Opponent' : 'Edit Opponent'}
            </h3>
            <div style={{ display: 'grid', gap: 10, marginBottom: 12 }}>
              <input
                style={inputStyle}
                aria-label="Opponent full name" placeholder="Full name (e.g. Wanderers Cricket Club) *"
                value={form.canonical_name}
                onChange={e => setForm(p => ({ ...p, canonical_name: e.target.value }))}
              />
              <input
                style={inputStyle}
                aria-label="Opponent short name" placeholder="Short name (e.g. Wanderers)"
                value={form.short_name}
                onChange={e => setForm(p => ({ ...p, short_name: e.target.value }))}
              />
              <input
                style={inputStyle}
                aria-label="Opponent aliases, comma-separated" placeholder="Aliases (comma-separated, e.g. Wands, WCC)"
                value={form.aliases}
                onChange={e => setForm(p => ({ ...p, aliases: e.target.value }))}
              />
            </div>
            {error && <p style={{ color: 'var(--red)', fontSize: 13, marginBottom: 8 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-ghost" onClick={() => setEditId(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        )}

        {loading ? (
          <div style={{ color: 'var(--muted)' }}>Loading...</div>
        ) : opponents.length === 0 ? (
          <div style={{ color: 'var(--muted)', textAlign: 'center', padding: '40px 0' }}>No opponents yet.</div>
        ) : (
          <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
            <table className="table table-stack" style={{ minWidth: 480 }}>
              <thead>
                <tr><th>Opponent</th><th>Short Name</th><th>Aliases</th><th></th></tr>
              </thead>
              <tbody>
                {opponents.map(o => (
                  <Fragment key={o.id}>
                  <tr>
                    <td style={{ fontWeight: 600 }}>{o.canonical_name}</td>
                    <td style={{ color: 'var(--muted)' }} data-label="Short name">{o.short_name || '—'}</td>
                    <td style={{ color: 'var(--muted)', fontSize: 12 }} data-label="Also known as">{o.aliases.length ? o.aliases.join(', ') : '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="btn btn-ghost" aria-expanded={openPlayers === o.id}
                          onClick={() => setOpenPlayers(p => (p === o.id ? null : o.id))}
                          style={{ fontSize: 12, padding: '4px 10px', whiteSpace: 'nowrap' }}>
                          Players ({playerCounts[o.id] ?? 0})
                        </button>
                        <button className="btn btn-ghost" onClick={() => startEdit(o)} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined} style={{ fontSize: 12, padding: '4px 10px' }}>Edit</button>
                        <button className="btn btn-ghost" onClick={() => handleDelete(o.id)} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined} style={{ fontSize: 12, padding: '4px 10px', color: 'var(--red)' }}>Delete</button>
                      </div>
                    </td>
                  </tr>
                  {openPlayers === o.id && (
                    <tr>
                      <td colSpan={4}>
                        <OppositionPlayers opponentId={o.id} readOnly={readOnly}
                          onActiveCount={n => setPlayerCounts(p => ({ ...p, [o.id]: n }))} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px',
  background: 'var(--surface)', border: '1px solid var(--border)',
  borderRadius: 4, color: 'var(--text)', fontSize: 14,
}
