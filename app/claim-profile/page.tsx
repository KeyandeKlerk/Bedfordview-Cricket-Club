'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useSession, useWords } from '@/components/layout/SessionProvider'
import { allPages } from '@/lib/db/paging'
import { listSquad, listClaims, submitClaim, type SquadPlayer } from '@/lib/db/people'
import { toDbError, userMessage } from '@/lib/db/errors'

interface Player {
  id: string
  name: string
  batting_style: string | null
  bowling_style: string | null
}

interface PendingClaim {
  id: string
  player_id: string
  player: { name: string } | null
}

function toPlayer(p: SquadPlayer): Player {
  return { id: p.id!, name: p.display_name ?? '', batting_style: p.batting_style, bowling_style: p.bowling_style }
}

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()

export default function ClaimProfilePage() {
  const w = useWords()
  const router = useRouter()
  const session = useSession()
  const [players, setPlayers]       = useState<Player[]>([])
  const [selected, setSelected]     = useState<Player | null>(null)
  const [search, setSearch]         = useState('')
  const [fetching, setFetching]     = useState(true)
  const [saving, setSaving]         = useState(false)
  const [error, setError]           = useState<string | null>(null)
  const [pendingClaim, setPendingClaim]   = useState<PendingClaim | null>(null)
  const [submitted, setSubmitted]         = useState(false)
  const alreadyLinked = !!session.playerId
  const loading = !!session.userId && !alreadyLinked && fetching
  const q = search.toLowerCase()
  const filtered = q ? players.filter(p => p.name.toLowerCase().includes(q)) : players

  useEffect(() => {
    if (!session.userId) { router.push('/login?next=/claim-profile'); return }
    if (session.playerId) return
    let cancelled = false
    async function init() {
      try {
        const db = createBrowserDb()
        // Own pending claim (RLS limits non-admins to their own; admins filter by user).
        const claims = await listClaims(db, { status: 'pending', userId: session.userId ?? undefined })
        const squad = (await allPages((page) => listSquad(db, { page }))).filter(p => !p.is_junior).map(toPlayer)
        if (cancelled) return
        if (claims[0]) {
          const c = claims[0]
          const who = squad.find(p => p.id === c.player_id)
          setPendingClaim({ id: c.id, player_id: c.player_id, player: who ? { name: who.name } : null })
        } else {
          setPlayers(squad)
        }
      } catch (err) {
        if (!cancelled) setError(userMessage(toDbError(err).code))
      } finally {
        if (!cancelled) setFetching(false)
      }
    }
    init()
    return () => { cancelled = true }
  }, [router, session.userId, session.playerId])

  async function handleSubmitClaim() {
    if (!selected) return
    setSaving(true); setError(null)
    try {
      await submitClaim(createBrowserDb(), selected.id)
      setSubmitted(true)
    } catch (err) {
      const e = toDbError(err)
      setError(e.code === 'CLAIM_EXISTS'
        ? `This ${w.person} already has a pending claim, is already linked, or you already have a claim in progress.`
        : userMessage(e.code))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: 'var(--muted)', fontSize: 14 }}>Loading…</div>
    </div>
  )

  return (
    <>
      <style>{`
        .cl-wrap { min-height: 100vh; padding: var(--nav-h, 64px) 0 60px; }
        .cl-hero {
          background: linear-gradient(180deg, #060f22 0%, #050c1a 100%);
          border-bottom: 1px solid var(--border);
          padding: 40px 0 36px; margin-bottom: 32px;
        }
        .cl-eyebrow {
          font-family: var(--font-display); font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase; color: var(--sky);
          margin-bottom: 10px; display: flex; align-items: center; gap: 10px;
        }
        .cl-eyebrow::before { content:''; display:inline-block; width:20px; height:1px; background:var(--sky); }
        .cl-title {
          font-family: var(--font-display); font-size: clamp(26px,4vw,40px);
          font-weight: 800; color: #f0f8ff; letter-spacing: -0.02em; margin: 0 0 10px;
        }
        .cl-sub { font-size: 14px; color: var(--muted); line-height: 1.6; max-width: 520px; }
        .cl-body { max-width: 560px; margin: 0 auto; padding: 0 20px; }
        .cl-card {
          display: flex; align-items: center; gap: 14px;
          padding: 14px 16px; border-radius: 10px;
          border: 1px solid var(--border); background: rgba(255,255,255,0.02);
          cursor: pointer; transition: border-color 0.15s, background 0.15s; margin-bottom: 8px;
        }
        .cl-card:hover { border-color: rgba(59,130,246,0.4); background: rgba(59,130,246,0.05); }
        .cl-card.selected { border-color: #3b82f6; background: rgba(59,130,246,0.1); }
        .cl-avatar {
          width: 40px; height: 40px; border-radius: 10px; flex-shrink: 0;
          background: linear-gradient(135deg, #1d4ed8, #0ea5e9);
          display: flex; align-items: center; justify-content: center;
          font-family: var(--font-display); font-size: 14px; font-weight: 800; color: #fff;
        }
        .cl-confirm-panel {
          margin-top: 24px; padding: 20px; border-radius: 12px;
          background: rgba(59,130,246,0.08); border: 1px solid rgba(59,130,246,0.3);
        }
        .cl-state-card {
          padding: 32px; text-align: center; border-radius: 14px; margin-top: 8px;
        }
        .cl-state-card.success { background: rgba(34,197,94,0.08); border: 1px solid rgba(34,197,94,0.3); }
        .cl-state-card.pending { background: rgba(245,158,11,0.08); border: 1px solid rgba(245,158,11,0.3); }
        .cl-state-card.linked  { background: rgba(59,130,246,0.08); border: 1px solid rgba(59,130,246,0.3); }
        .cl-state-title { font-family: var(--font-display); font-size: 22px; font-weight: 800; margin-bottom: 8px; }
        .cl-state-sub { font-size: 14px; color: var(--muted); line-height: 1.6; margin-bottom: 20px; }
        .cl-empty { padding: 40px 0; text-align: center; color: var(--muted); font-size: 14px; }
      `}</style>

      <div className="cl-wrap">
        <div className="cl-hero">
          <div className="container">
            <div className="cl-eyebrow">Profile</div>
            <h1 className="cl-title">Claim Your {w.Person} Profile</h1>
            <p className="cl-sub">
              Link your account to your {w.person} record to unlock your personal stats and history.
            </p>
          </div>
        </div>

        <div className="cl-body">
          {alreadyLinked ? (
            <div className="cl-state-card linked">
              <div style={{ fontSize: 36, marginBottom: 12, color: '#93c5fd' }}>✓</div>
              <div className="cl-state-title" style={{ color: '#93c5fd' }}>Profile Already Linked</div>
              <div className="cl-state-sub">Your account is already connected to a {w.person} record.</div>
              <button className="btn btn-primary" onClick={() => router.push('/dashboard')}>Go to Dashboard</button>
            </div>

          ) : pendingClaim ? (
            <div className="cl-state-card pending">
              <div style={{ fontSize: 36, marginBottom: 12 }}>⏳</div>
              <div className="cl-state-title" style={{ color: '#fbbf24' }}>Claim Pending Approval</div>
              <div className="cl-state-sub">
                Your claim for <strong style={{ color: 'var(--text)' }}>
                  {pendingClaim.player?.name ?? `the selected ${w.person}`}
                </strong> is waiting for admin review. You&apos;ll be notified once it&apos;s approved.
              </div>
              <button className="btn btn-ghost" onClick={() => router.push('/dashboard')}>Back to Dashboard</button>
            </div>

          ) : submitted ? (
            <div className="cl-state-card success">
              <div style={{ fontSize: 36, marginBottom: 12 }}>📨</div>
              <div className="cl-state-title" style={{ color: '#86efac' }}>Claim Submitted</div>
              <div className="cl-state-sub">
                Your claim for <strong style={{ color: 'var(--text)' }}>
                  {selected?.name}
                </strong> has been sent to an admin for approval. You&apos;ll receive a notification when it&apos;s reviewed.
              </div>
              <button className="btn btn-primary" onClick={() => router.push('/dashboard')}>Back to Dashboard</button>
            </div>

          ) : (
            <>
              <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 20, lineHeight: 1.6 }}>
                Search for your name below. If you don&apos;t appear, ask an admin to add you to the {w.person} list first.
              </p>

              <input
                className="input"
                aria-label="Search profiles by name" placeholder="Search by name…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ marginBottom: 16, width: '100%' }}
                autoFocus
              />

              {filtered.length === 0 ? (
                <div className="cl-empty">
                  {search ? `No available ${w.people} matching "${search}"` : `No unclaimed ${w.people} found.`}
                </div>
              ) : (
                filtered.map(p => {
                  const isSelected = selected?.id === p.id
                  const initials = initialsOf(p.name)
                  const meta = [p.batting_style, p.bowling_style].filter(Boolean).join(' · ')
                  return (
                    <div
                      key={p.id}
                      className={`cl-card${isSelected ? ' selected' : ''}`}
                      onClick={() => setSelected(isSelected ? null : p)}
                    >
                      <div className="cl-avatar">{initials}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text)' }}>{p.name}</div>
                        {meta && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{meta}</div>}
                      </div>
                      {isSelected && (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                      )}
                    </div>
                  )
                })
              )}

              {selected && (
                <div className="cl-confirm-panel">
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>Claiming:</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: '#93c5fd', marginBottom: 4 }}>
                    {selected.name}
                  </div>
                  {(selected.batting_style || selected.bowling_style) && (
                    <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
                      {[selected.batting_style, selected.bowling_style].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16, lineHeight: 1.6 }}>
                    An admin will review your request. Only claim a profile that belongs to you.
                  </p>
                  {error && <p style={{ color: 'var(--red, #ef4444)', fontSize: 13, marginBottom: 12 }}>{error}</p>}
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      className="btn btn-primary"
                      disabled={saving}
                      onClick={handleSubmitClaim}
                      style={{ flex: 1, justifyContent: 'center', padding: '12px 0' }}
                    >
                      {saving ? 'Submitting…' : 'Submit Claim'}
                    </button>
                    <button className="btn btn-ghost" onClick={() => setSelected(null)} style={{ padding: '12px 16px' }}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}
