'use client'
import { useState, useEffect, useId } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { hasCapability } from '@/lib/db/session'
import { hasNoTeam, OTHER_PLAYER_HINT } from '@/lib/coach-teams'
import NoTeamYet from '@/components/NoTeamYet'
import { createPlayer, listEditablePlayerIds, listPlayersAdmin, setPlayerActive, type Player } from '@/lib/db/people'
import { PAGE_SIZE } from '@/lib/db/paging'
import { toDbError } from '@/lib/db/errors'

const BATTING_STYLES = ['Right-hand bat', 'Left-hand bat']
const BOWLING_STYLES = [
  'Right-arm fast', 'Right-arm medium', 'Right-arm off-spin', 'Right-arm leg-spin',
  'Left-arm fast', 'Left-arm medium', 'Left-arm orthodox', 'Left-arm wrist-spin', 'Does not bowl',
]

const EMPTY_FORM = { first_name: '', last_name: '', batting_style: '', bowling_style: '' }
const fullName = (p: Player) => `${p.first_name} ${p.last_name}`

export default function PlayersPage() {
  const w = useWords()
  const uid = useId()
  const router = useRouter()
  const session = useSession()
  const { readOnly: suspended } = useClubStatus()
  const limited = session.coachedTeamIds !== null
  const readOnly = suspended || hasNoTeam(session)
  // A coach limited to their own teams: who they may change. Null = not read yet.
  const [editable, setEditable] = useState<Set<string> | null>(null)
  const roProps = { title: suspended ? READ_ONLY_HINT : undefined }
  const canManage = hasCapability(session, 'coach')
  const [players, setPlayers] = useState<Player[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)

  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<string | null>(null)

  async function loadPage(p: number) {
    const rows = await listPlayersAdmin(createBrowserDb(), { page: p })
    setHasMore(rows.length === PAGE_SIZE)
    setPlayers(ps => {
      const seen = new Set(ps.map(x => x.id))
      return p === 0 ? rows : [...ps, ...rows.filter(r => !seen.has(r.id))]
    })
  }

  useEffect(() => {
    if (!session.userId) { router.push('/login'); return }
    if (!canManage) { router.replace('/dashboard'); return }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    loadPage(0).catch(e => setError(toDbError(e).message)).finally(() => setLoading(false))
  }, [session.userId, canManage]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (limited) listEditablePlayerIds(createBrowserDb()).then(ids => setEditable(new Set(ids))).catch(e => setError(toDbError(e).message))
  }, [limited])

  function openForm() {
    setForm(EMPTY_FORM)
    setCreated(null)
    setError('')
    setShowForm(true)
  }

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  async function handleCreate() {
    setError('')
    if (!form.first_name.trim() || !form.last_name.trim()) {
      setError('First and last name are required.')
      return
    }
    setCreating(true)
    try {
      const player = await createPlayer(createBrowserDb(), {
        first_name: form.first_name.trim(), last_name: form.last_name.trim(),
        batting_style: form.batting_style || null, bowling_style: form.bowling_style || null,
        is_junior: false, is_active: true,
      })
      setPlayers(ps => [...ps, player].sort((a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name)))
      setEditable(prev => prev && new Set(prev).add(player.id))
      setCreated(fullName(player))
    } catch (err) {
      setError(toDbError(err).message)
    } finally {
      setCreating(false)
    }
  }

  async function toggleActive(p: Player) {
    setSaving(p.id)
    setError('')
    try {
      const updated = await setPlayerActive(createBrowserDb(), p.id, !p.is_active)
      setPlayers(ps => ps.map(x => x.id === p.id ? updated : x))
    } catch (err) {
      setError(toDbError(err).message)
    } finally {
      setSaving(null)
    }
  }

  if (loading) return (
    <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>
      Loading…
    </div>
  )

  return (
    <>
            <style>{`
        .pl-page { padding-top: var(--nav-h); min-height: 100vh; padding-bottom: 80px; }
        .pl-hero {
          background: var(--deep);
          border-bottom: 1px solid var(--border);
          padding: 32px 0;
          margin-bottom: 40px;
        }
        .pl-hero-row {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
        }
        .pl-breadcrumb {
          font-family: var(--font-display);
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: var(--muted);
          margin-bottom: 10px;
        }
        .pl-breadcrumb a { color: var(--accent); text-decoration: none; }
        .pl-breadcrumb a:hover { text-decoration: underline; }
        .pl-title {
          font-family: var(--font-display);
          font-size: 40px;
          font-weight: 900;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }
        .pl-subtitle { font-size: 14px; color: var(--muted); margin-top: 6px; }

        /* ADD PLAYER FORM */
        .add-form {
          background: var(--panel);
          border: 1px solid var(--accent);
          border-radius: 4px;
          padding: 24px;
          margin-bottom: 28px;
        }
        .add-form-title {
          font-family: var(--font-display);
          font-size: 18px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          margin-bottom: 20px;
        }
        .add-form-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
          margin-bottom: 16px;
        }
        @media (max-width: 600px) { .add-form-grid { grid-template-columns: 1fr; } }
        .add-form-actions { display: flex; gap: 10px; margin-top: 20px; flex-wrap: wrap; }

        .temp-pw-row {
          display: flex;
          align-items: center;
          gap: 10px;
          background: rgb(var(--c-veil) / 0.04);
          border: 1px solid var(--border);
          border-radius: 2px;
          padding: 10px 14px;
        }
        .temp-pw-label {
          font-family: var(--font-display);
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--muted);
          flex-shrink: 0;
        }
        .temp-pw-val {
          font-family: monospace;
          font-size: 15px;
          color: var(--accent);
          flex: 1;
          letter-spacing: 0.05em;
        }
        .copy-btn {
          font-family: var(--font-display);
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          background: none;
          border: 1px solid var(--border);
          border-radius: 2px;
          color: var(--muted);
          padding: 4px 10px;
          cursor: pointer;
          transition: border-color 0.15s, color 0.15s;
          flex-shrink: 0;
        }
        .copy-btn:hover { border-color: var(--accent); color: var(--accent); }

        /* SUCCESS BANNER */
        .success-banner {
          background: rgb(var(--c-lime) / 0.08);
          border: 1px solid rgb(var(--c-lime) / 0.3);
          border-radius: 4px;
          padding: 20px 24px;
          margin-bottom: 28px;
        }
        .success-banner-title {
          font-family: var(--font-display);
          font-size: 16px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--accent);
          margin-bottom: 8px;
        }
        .success-banner p { font-size: 14px; color: var(--muted); margin-bottom: 10px; }
        .success-pw-row {
          display: flex;
          align-items: center;
          gap: 10px;
          background: rgba(0,0,0,0.3);
          border-radius: 2px;
          padding: 10px 14px;
          margin-top: 8px;
        }
        .success-pw-val { font-family: monospace; font-size: 16px; color: var(--accent); flex: 1; }

        /* TABLE */
        .pl-table-wrap {
          background: var(--panel);
          border: 1px solid var(--border);
          border-radius: 4px;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .pl-table { width: 100%; border-collapse: collapse; }
        .pl-table th {
          padding: 12px 16px;
          text-align: left;
          font-family: var(--font-display);
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: var(--muted);
          border-bottom: 1px solid var(--border);
          background: var(--deep);
        }
        .pl-table td {
          padding: 14px 16px;
          border-bottom: 1px solid var(--border);
          font-size: 14px;
          color: var(--text);
          vertical-align: middle;
        }
        .pl-table tr:last-child td { border-bottom: none; }
        .pl-table tr:hover td { background: rgb(var(--c-veil) / 0.02); }
        .pl-name { font-weight: 600; }
        .pl-email { color: var(--muted); font-size: 12px; margin-top: 2px; }
        .pl-inactive { opacity: 0.45; }

        .role-select {
          background: var(--deep);
          border: 1px solid var(--border);
          border-radius: 2px;
          color: var(--text);
          font-family: var(--font-display);
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          padding: 6px 10px;
          cursor: pointer;
          transition: border-color 0.15s;
        }
        .role-select:hover { border-color: var(--accent); }
        .role-select:disabled { opacity: 0.5; cursor: default; }

        .error-box {
          background: rgb(var(--c-red-brick) / 0.12);
          border: 1px solid rgb(var(--c-red-brick) / 0.3);
          color: var(--red);
          padding: 12px 16px;
          border-radius: 2px;
          font-size: 14px;
          margin-bottom: 20px;
        }
        @media (max-width: 600px) {
          .pl-col-style, .pl-col-joined { display: none; }
        }
      `}</style>

      <div className="pl-page">
        <div className="pl-hero">
          <div className="container">
            <div className="pl-breadcrumb">
              <Link href="/dashboard">Dashboard</Link> / {w.People}
            </div>
            <div className="pl-hero-row">
              <div>
                <div className="pl-title">Manage Squad</div>
                <div className="pl-subtitle">{players.length} {players.length !== 1 ? w.people : w.person}{players.some(p => !p.is_active && !p.archived_at) ? ` · ${players.filter(p => !p.is_active && !p.archived_at).length} inactive` : ''}</div>
              </div>
              {!showForm && (
                <button className="btn btn-primary" onClick={openForm} disabled={readOnly} {...roProps} style={{ flexShrink: 0 }}>
                  + Add Player
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="container">
          <NoTeamYet />
          {error && <div className="error-box">{error}</div>}

          {/* SUCCESS BANNER */}
          {created && (
            <div className="success-banner">
              <div className="success-banner-title">{w.Person} added</div>
              <p><strong style={{ color: 'var(--text)' }}>{created}</strong> has been added to the squad. They can claim the profile from their own account.</p>
              <button className="btn btn-ghost" style={{ marginTop: 14, fontSize: 13 }} onClick={() => { setCreated(null); openForm() }} disabled={readOnly} {...roProps}>
                Add Another
              </button>
            </div>
          )}

          {/* ADD PLAYER FORM */}
          {showForm && !created && (
            <div className="add-form">
              <div className="add-form-title">New {w.Person}</div>

              <div className="add-form-grid">
                <div className="field">
                  <label htmlFor={`${uid}-1`}>First Name *</label>
                  <input id={`${uid}-1`} className="input" value={form.first_name} onChange={e => set('first_name', e.target.value)} placeholder="e.g. James" />
                </div>
                <div className="field">
                  <label htmlFor={`${uid}-2`}>Last Name *</label>
                  <input id={`${uid}-2`} className="input" value={form.last_name} onChange={e => set('last_name', e.target.value)} placeholder="e.g. Smith" />
                </div>
                <div className="field">
                  <label htmlFor={`${uid}-3`}>Batting Style</label>
                  <select id={`${uid}-3`} className="select" value={form.batting_style} onChange={e => set('batting_style', e.target.value)}>
                    <option value="">Select…</option>
                    {BATTING_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`${uid}-4`}>Bowling Style</label>
                  <select id={`${uid}-4`} className="select" value={form.bowling_style} onChange={e => set('bowling_style', e.target.value)}>
                    <option value="">Select…</option>
                    {BOWLING_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div className="add-form-actions">
                <button className="btn btn-primary" onClick={handleCreate} disabled={creating || readOnly} {...roProps}>
                  {creating ? 'Adding…' : `Add ${w.Person}`}
                </button>
                <button className="btn btn-ghost" onClick={() => setShowForm(false)} disabled={creating}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* SEARCH */}
          <div style={{ position: 'relative', marginBottom: 16 }}>
            <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', fontSize: 18, pointerEvents: 'none' }}>⌕</span>
            <input
              className="input"
              style={{ paddingLeft: 40 }}
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label={`Search ${w.people}`} placeholder={`Search ${w.people}…`}
            />
            {search && (
              <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 16, padding: 0, lineHeight: 1 }}>✕</button>
            )}
          </div>

          {/* PLAYERS TABLE */}
          <div className="pl-table-wrap">
            <table className="pl-table">
              <thead>
                <tr>
                  <th>{w.Person}</th>
                  <th className="pl-col-style">Batting</th>
                  <th className="pl-col-style">Bowling</th>
                  <th className="pl-col-joined">Added</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {players.filter(p => !search || fullName(p).toLowerCase().includes(search.toLowerCase())).map(p => (
                  <tr key={p.id} className={!p.is_active ? 'pl-inactive' : ''}>
                    <td>
                      <div className="pl-name">{fullName(p)}</div>
                      <div className="pl-email">{p.is_junior ? 'Junior' : 'Senior'}{p.user_id ? ' · has login' : ''}</div>
                    </td>
                    <td className="pl-col-style" style={{ color: 'var(--muted)', fontSize: 13 }}>
                      {p.batting_style || '—'}
                    </td>
                    <td className="pl-col-style" style={{ color: 'var(--muted)', fontSize: 13 }}>
                      {p.bowling_style || '—'}
                    </td>
                    <td className="pl-col-joined" style={{ color: 'var(--muted)', fontSize: 13 }}>
                      {new Date(p.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                    <td>
                      {p.archived_at ? (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>Archived</span>
                      ) : limited && !editable?.has(p.id) ? (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }} title={OTHER_PLAYER_HINT}>{p.is_active ? 'Active' : 'Inactive'}</span>
                      ) : (
                        <button
                          className="copy-btn"
                          disabled={saving === p.id || readOnly}
                          {...roProps}
                          onClick={() => toggleActive(p)}
                          title={p.is_active ? 'Deactivate' : 'Activate'}
                        >
                          {p.is_active ? 'Active' : 'Inactive · Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasMore && (
            <div style={{ textAlign: 'center', margin: '16px 0' }}>
              <button className="btn btn-ghost" onClick={() => { const n = page + 1; setPage(n); loadPage(n).catch(e => setError(toDbError(e).message)) }}>Load more</button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
