'use client'
import { useCallback, useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { allPages } from '@/lib/db/paging'
import { grantRole, listClaims, listPlayersByIds, reviewClaim, revokeRole, type Player, type PlayerClaim } from '@/lib/db/people'
import type { Account } from '@/lib/db/admin/accounts'
import type { Capability } from '@/lib/db/types'
import { deleteAccountAction, inviteUserAction, listAccountsAction } from './actions'

const ALL_ROLES: Capability[] = ['shop', 'scorer', 'coach', 'admin']

const ROLE_BADGE: Record<Capability, string> = {
  shop:    'badge-gold',
  scorer:  'badge-gold',
  coach:   'badge-lime',
  admin:   'badge-lime',
}

export default function AdminUsersPage() {
  const { readOnly } = useClubStatus()
  const { userId: me } = useSession()
  const [accounts, setAccounts]     = useState<Account[]>([])
  const [claims, setClaims]         = useState<PlayerClaim[]>([])
  const [players, setPlayers]       = useState<Map<string, Player>>(new Map())
  const [loading, setLoading]       = useState(true)
  const [search, setSearch]         = useState('')
  const [error, setError]           = useState<string | null>(null)
  const [notice, setNotice]         = useState<string | null>(null)
  const [pendingRoles, setPendingRoles] = useState<Record<string, Capability>>({})
  const [saving, setSaving]         = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const db = createBrowserDb()
    const [acc, c] = await Promise.all([
      listAccountsAction(),
      allPages((page) => listClaims(db, { status: 'pending', page })).catch((e) => { setError(toDbError(e).message); return [] as PlayerClaim[] }),
    ])
    // Name only the players the pending claims are about (a capped squad list would leave later claims unnamed).
    const p = await listPlayersByIds(db, c.map((x) => x.player_id)).catch(() => [] as Player[])
    if (acc.ok) setAccounts(acc.data); else setError(acc.error)
    setClaims(c)
    setPlayers(new Map(p.map((x) => [x.id, x])))
    setLoading(false)
  }, [])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
  useEffect(() => { load() }, [load])

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    setSaving('invite'); setError(null); setNotice(null)
    const r = await inviteUserAction(inviteEmail)
    setSaving(null)
    if (!r.ok) { setError(r.error); return }
    setNotice(`Invitation sent to ${inviteEmail.trim()}.`)
    setInviteEmail('')
    await load()
  }

  async function handleAssign(userId: string) {
    const role = pendingRoles[userId] ?? availableRolesFor(userId)[0]
    if (!role) return
    setSaving(`assign:${userId}`); setError(null); setNotice(null)
    try {
      await grantRole(createBrowserDb(), userId, role)
      setPendingRoles(prev => { const n = { ...prev }; delete n[userId]; return n })
      await load()
    } catch (e) { setError(toDbError(e).message) }
    setSaving(null)
  }

  async function handleRevoke(userId: string, role: Capability) {
    setSaving(`revoke:${userId}:${role}`); setError(null); setNotice(null)
    try {
      await revokeRole(createBrowserDb(), userId, role)
      setAccounts(prev => prev.map(a => a.id === userId ? { ...a, capabilities: a.capabilities.filter(r => r !== role) } : a))
    } catch (e) { setError(toDbError(e).message) }
    setSaving(null)
  }

  async function handleDelete(userId: string) {
    setSaving(`delete:${userId}`); setError(null); setNotice(null)
    const r = await deleteAccountAction(userId)
    setSaving(null)
    setConfirmDelete(null)
    if (!r.ok) { setError(r.error); await load(); return }
    setAccounts(prev => prev.filter(a => a.id !== userId))
  }

  async function handleReview(c: PlayerClaim, approve: boolean) {
    setSaving(`claim:${c.id}`); setError(null); setNotice(null)
    try {
      await reviewClaim(createBrowserDb(), c.id, approve)
      setClaims(prev => prev.filter(x => x.id !== c.id))
    } catch (e) { setError(toDbError(e).message) }
    setSaving(null)
  }

  function availableRolesFor(userId: string) {
    const a = accounts.find(x => x.id === userId)
    return a ? ALL_ROLES.filter(r => !a.capabilities.includes(r)) : [...ALL_ROLES]
  }

  const filtered = accounts.filter(a => !search || (a.email ?? '').toLowerCase().includes(search.toLowerCase()))
  const emailOf = (id: string) => accounts.find(a => a.id === id)?.email ?? id.slice(0, 8)
  const playerName = (id: string) => { const p = players.get(id); return p ? `${p.first_name} ${p.last_name}` : id.slice(0, 8) }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <style>{`
        .um-search {
          width: 100%; padding: 10px 14px;
          background: var(--surface); border: 1px solid var(--border);
          border-radius: 4px; color: var(--text); font-size: 14px;
          margin-bottom: 24px;
        }
        .um-search:focus { outline: none; border-color: var(--blue-mid); }
        .um-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        .um-wrap .table { min-width: 640px; }
        .um-role-list { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
        .um-role-chip {
          display: inline-flex; align-items: center; gap: 3px;
          padding: 2px 8px 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600;
          background: var(--surface); border: 1px solid var(--border); color: var(--text);
          line-height: 1.6; white-space: nowrap;
        }
        .um-role-chip button {
          background: none; border: none; cursor: pointer; padding: 0 0 0 2px;
          color: var(--muted); font-size: 14px; line-height: 1; display: flex; align-items: center;
        }
        .um-role-chip button:hover { color: var(--red); }
        .um-role-chip button:disabled { opacity: 0.4; cursor: not-allowed; }
        .um-add-row { display: flex; gap: 6px; align-items: center; }
        .um-select {
          padding: 5px 8px; background: var(--surface); border: 1px solid var(--border);
          border-radius: 4px; color: var(--text); font-size: 12px; min-height: 32px;
        }
        .um-name { font-weight: 600; font-size: 14px; color: var(--text); }
        .um-email { font-size: 12px; color: var(--muted); margin-top: 1px; }
        .um-del-row { display: flex; gap: 6px; align-items: center; white-space: nowrap; }
        .um-del-label { font-size: 12px; color: var(--muted); }
        .um-count { font-size: 12px; color: var(--muted); margin-bottom: 16px; }
      `}</style>

      <div className="page-hero">
        <div className="container">
          <div className="section-label">Admin</div>
          <h1>Accounts</h1>
        </div>
      </div>

      <div className="container" style={{ paddingTop: 32, maxWidth: 900 }}>
        {error && (
          <div role="alert" style={{
            color: 'var(--red)', background: 'rgb(var(--c-red) / 0.08)',
            border: '1px solid var(--red)', borderRadius: 4,
            padding: '10px 14px', marginBottom: 16, fontSize: 13,
          }}>
            {error}
          </div>
        )}
        {notice && (
          <div role="status" style={{
            color: 'rgb(var(--c-green-bright))', background: 'rgb(var(--c-green) / 0.12)', border: '1px solid rgb(var(--c-green) / 0.4)',
            borderRadius: 4, padding: '10px 14px', marginBottom: 16, fontSize: 13,
          }}>
            {notice}
          </div>
        )}

        <form onSubmit={handleInvite} style={{ display: 'flex', gap: 10, marginBottom: 24, flexWrap: 'wrap' }}>
          <input
            className="um-search" style={{ marginBottom: 0, flex: 1, minWidth: 220 }}
            type="email" required placeholder="Invite by email…" aria-label="Invite by email"
            value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={readOnly || saving === 'invite'} title={readOnly ? READ_ONLY_HINT : undefined}>
            {saving === 'invite' ? 'Sending…' : 'Send invite'}
          </button>
        </form>

        {claims.length > 0 && (
          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 4, padding: 20, marginBottom: 28 }}>
            <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 800, textTransform: 'uppercase', marginBottom: 12, fontSize: 14 }}>
              Profile claims to review ({claims.length})
            </h3>
            {claims.map(c => (
              <div key={c.id} data-testid="claim-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div className="um-name">{emailOf(c.user_id)} wants {playerName(c.player_id)}</div>
                  {c.note && <div className="um-email">{c.note}</div>}
                </div>
                <button className="btn btn-primary" style={{ fontSize: 12, padding: '4px 12px' }} title={readOnly ? READ_ONLY_HINT : undefined} disabled={readOnly || saving === `claim:${c.id}`} onClick={() => handleReview(c, true)}>Approve</button>
                <button className="btn btn-ghost" style={{ fontSize: 12, padding: '4px 12px', color: 'var(--red)' }} title={readOnly ? READ_ONLY_HINT : undefined} disabled={readOnly || saving === `claim:${c.id}`} onClick={() => handleReview(c, false)}>Reject</button>
              </div>
            ))}
          </div>
        )}

        <input
          className="um-search"
          aria-label="Search accounts by email" placeholder="Search by email…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        {loading ? (
          <div style={{ color: 'var(--muted)' }}>Loading…</div>
        ) : (
          <>
            <div className="um-count">{filtered.length} account{filtered.length !== 1 ? 's' : ''}</div>
            <div className="um-wrap">
              <table className="table table-stack">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Current Roles</th>
                    <th>Add Role</th>
                    <th>Joined</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(u => {
                    const available = availableRolesFor(u.id)
                    const isDeleting = saving === `delete:${u.id}`
                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="um-name">{u.email ?? u.id}</div>
                          <div className="um-email">{u.confirmed ? (u.lastSignInAt ? `Last sign-in ${new Date(u.lastSignInAt).toLocaleDateString()}` : 'Never signed in') : 'Invited, not yet accepted'}</div>
                        </td>
                        <td>
                          <div className="um-role-list">
                            {u.capabilities.length === 0 && <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                            {u.capabilities.map(r => (
                              <span key={r} className={`um-role-chip badge ${ROLE_BADGE[r] ?? 'badge-blue'}`}>
                                {r}
                                <button
                                  title={readOnly ? READ_ONLY_HINT : `Revoke ${r}`}
                                  aria-label={`Revoke ${r}`}
                                  disabled={readOnly || saving === `revoke:${u.id}:${r}`}
                                  onClick={() => handleRevoke(u.id, r)}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>
                          {available.length > 0 && (
                            <div className="um-add-row">
                              <select
                                className="um-select"
                                value={pendingRoles[u.id] ?? available[0]}
                                onChange={e => setPendingRoles(prev => ({ ...prev, [u.id]: e.target.value as Capability }))}
                              >
                                {available.map(r => <option key={r} value={r}>{r}</option>)}
                              </select>
                              <button
                                className="btn btn-primary"
                                style={{ fontSize: 12, padding: '5px 12px', minHeight: 32 }}
                                disabled={readOnly || saving === `assign:${u.id}`}
                                title={readOnly ? READ_ONLY_HINT : undefined}
                                onClick={() => handleAssign(u.id)}
                              >
                                {saving === `assign:${u.id}` ? '…' : 'Assign'}
                              </button>
                            </div>
                          )}
                        </td>
                        <td style={{ color: 'var(--muted)', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {new Date(u.createdAt).toLocaleDateString()}
                        </td>
                        <td>
                          {u.id === me ? null : confirmDelete === u.id ? (
                            <div className="um-del-row">
                              <span className="um-del-label">Sure?</span>
                              <button className="btn btn-ghost" style={{ fontSize: 12, color: 'var(--red)', padding: '2px 8px' }}
                                disabled={readOnly || isDeleting} title={readOnly ? READ_ONLY_HINT : undefined} onClick={() => handleDelete(u.id)}>
                                {isDeleting ? '…' : 'Delete'}
                              </button>
                              <button className="btn btn-ghost" style={{ fontSize: 12, padding: '2px 8px' }} onClick={() => setConfirmDelete(null)}>Cancel</button>
                            </div>
                          ) : (
                            <button className="btn btn-ghost" style={{ fontSize: 12, color: 'var(--muted)', padding: '2px 8px' }}
                              disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined} onClick={() => setConfirmDelete(u.id)}>
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ color: 'var(--muted)', textAlign: 'center', padding: 32 }}>
                        {search ? `No accounts matching "${search}"` : 'No accounts found'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
