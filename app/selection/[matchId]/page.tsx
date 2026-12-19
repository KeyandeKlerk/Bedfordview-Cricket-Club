'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClub, useModules, useSession, useClubStatus, useWords } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { READ_ONLY_HINT } from '@/lib/club-status'
import {
  confirmSelection, getSelection, membershipStatus, withdrawSelection,
  type MembershipStatus, type SelectionEntry,
} from '@/lib/db/availability'
import { getMatch, type MatchWithRefs } from '@/lib/db/cricket'
import { getClubSettings } from '@/lib/db/club'
import { listMyDependants, listSquad } from '@/lib/db/people'
import { toDbError } from '@/lib/db/errors'
import FixtureActions from '@/components/share/FixtureActions'
import AnnouncedXi from '@/components/share/AnnouncedXi'

type Selection = SelectionEntry

interface TeamMate {
  player_id: string
  position: number | null
  role: string
  name: string
}

interface ActablePlayer {
  id: string
  name: string
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}

function formatTime(d: string) {
  return new Date(d).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })
}

const ROLE_LABELS: Record<string, string> = {
  player: 'Playing XI',
  reserve: 'Reserve',
  '12th_man': '12th Man',
}

export default function SelectionConfirmPage() {
  const w = useWords()
  const { matchId } = useParams<{ matchId: string }>()
  const router = useRouter()
  const session = useSession()
  const club = useClub()
  const { readOnly } = useClubStatus()
  const membershipsOn = moduleOn(useModules(), 'memberships')

  const [match, setMatch] = useState<MatchWithRefs | null>(null)
  const [selectionsByPlayer, setSelectionsByPlayer] = useState<Record<string, Selection>>({})
  const [teammates, setTeammates] = useState<TeamMate[]>([])
  const [actablePlayers, setActablePlayers] = useState<ActablePlayer[]>([])
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [membership, setMembership] = useState<Record<string, MembershipStatus>>({})
  const [membershipRequired, setMembershipRequired] = useState(false)
  const [nameMap, setNameMap] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [withdrawConfirm, setWithdrawConfirm] = useState(false)

  async function loadSelections(players: ActablePlayer[], names: Map<string, string>) {
    const entries = await getSelection(createBrowserDb(), matchId)
    const mine = new Set(players.map(p => p.id))
    const map: Record<string, Selection> = {}
    for (const e of entries) if (mine.has(e.player_id)) map[e.player_id] = e
    setSelectionsByPlayer(map)
    setTeammates(
      entries
        .filter(e => e.status === 'selected' || e.status === 'confirmed')
        .map(e => ({ player_id: e.player_id, position: e.position, role: e.role, name: names.get(e.player_id) ?? 'Player' })),
    )
  }

  useEffect(() => {
    if (!session.userId) { router.push('/login'); return }
    async function load() {
      try {
        const db = createBrowserDb()
        const [deps, squad, settings, m] = await Promise.all([
          listMyDependants(db), listSquad(db), getClubSettings(db), getMatch(db, matchId).catch(() => null),
        ])
        if (!m) { router.push('/dashboard'); return }
        setMatch(m)
        setMembershipRequired(settings.require_membership_for_selection)

        const players: ActablePlayer[] = []
        if (session.playerId) players.push({ id: session.playerId, name: 'You' })
        for (const p of deps.filter(d => d.user_id == null)) players.push({ id: p.id, name: `${p.first_name} ${p.last_name}` })
        setActablePlayers(players)
        if (players.length === 0) { setLoading(false); return }
        setSelectedPlayerId(players[0].id)

        const names = new Map<string, string>(squad.map(p => [p.id ?? '', p.display_name ?? 'Player']))
        for (const p of deps) names.set(p.id, `${p.first_name} ${p.last_name}`)
        if (session.playerId && !names.has(session.playerId)) names.set(session.playerId, 'You')
        setNameMap(names)
        await loadSelections(players, names)
        const ms = await membershipStatus(db, players.map(p => p.id)).catch(() => [])
        setMembership(Object.fromEntries(ms.map(r => [r.player_id ?? '', r])))
      } catch (e) {
        setError(toDbError(e).message)
      }
      setLoading(false)
    }
    load()
  }, [matchId, router, session.userId, session.playerId]) // eslint-disable-line react-hooks/exhaustive-deps

  function selectPlayer(playerId: string) {
    setSelectedPlayerId(playerId)
    setError(null)
    setWithdrawConfirm(false)
  }

  async function handleConfirm() {
    if (!selectedPlayerId) return
    setConfirming(true); setError(null)
    try {
      await confirmSelection(createBrowserDb(), matchId, selectedPlayerId)
      await loadSelections(actablePlayers, nameMap)
    } catch (e) {
      setError(toDbError(e).message)
    }
    setConfirming(false)
  }

  async function handleWithdraw() {
    if (!selectedPlayerId) return
    setWithdrawing(true); setError(null)
    try {
      await withdrawSelection(createBrowserDb(), matchId, selectedPlayerId, 'Withdrawn by player')
      await loadSelections(actablePlayers, nameMap)
      setWithdrawConfirm(false)
    } catch (e) {
      setError(toDbError(e).message)
      setWithdrawConfirm(false)
    }
    setWithdrawing(false)
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: 'var(--muted)', fontSize: 14 }}>Loading…</div>
    </div>
  )

  if (actablePlayers.length === 0) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, padding: 24 }}>
      <div style={{ fontSize: 40 }}>⚠️</div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'rgb(var(--c-ink-strong))', textAlign: 'center' }}>
        No Player Profile
      </div>
      <div style={{ fontSize: 14, color: 'var(--muted)', textAlign: 'center', maxWidth: 300 }}>
        You need a {w.person} profile to confirm selection. Create or claim one from your dashboard.
      </div>
      <button className="btn btn-primary" onClick={() => router.push('/dashboard')}>
        Go to Dashboard →
      </button>
    </div>
  )

  const selection = selectedPlayerId ? selectionsByPlayer[selectedPlayerId] : undefined

  const category = match?.team.category
  const isWithdrawn = selection?.status === 'withdrawn'
  const isConfirmed = selection?.status === 'confirmed' || !!selection?.confirmed_at

  return (
    <>
      <style>{`
        .sel-wrap { min-height: 100vh; padding-bottom: 60px; }
        .sel-hero {
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
          border-bottom: 1px solid var(--border);
          padding: calc(var(--nav-h) + 32px) 0 32px; margin-bottom: 32px;
        }
        .sel-eyebrow {
          font-family: var(--font-display); font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase; color: var(--accent-text);
          margin-bottom: 10px; display: flex; align-items: center; gap: 10px;
        }
        .sel-eyebrow::before { content:''; display:inline-block; width:20px; height:1px; background:var(--accent-text); }
        .sel-title { font-family: var(--font-display); font-size: clamp(22px,4vw,36px); font-weight: 800; color: rgb(var(--c-ink-strong)); margin: 0 0 6px; }
        .sel-sub { font-size: 14px; color: var(--muted); }
        .sel-body { max-width: 480px; margin: 0 auto; padding: 0 20px; }
        .player-switcher {
          display: flex; gap: 8px; margin-bottom: 20px; flex-wrap: wrap;
        }
        .player-tab {
          padding: 8px 16px; border-radius: 999px; font-size: 13px; font-weight: 700;
          border: 1px solid var(--border); background: rgb(var(--c-veil) / 0.02);
          color: var(--muted); cursor: pointer; transition: border-color 0.15s, background 0.15s, color 0.15s;
        }
        .player-tab.active {
          border-color: rgb(var(--c-blue-mid) / 0.5); background: rgb(var(--c-blue-mid) / 0.12); color: rgb(var(--c-ink-soft));
        }
        .sel-card {
          padding: 24px; border-radius: 14px;
          border: 1px solid var(--border); background: rgb(var(--c-veil) / 0.02);
          margin-bottom: 20px;
        }
        .sel-position {
          font-family: var(--font-display); font-size: 64px; font-weight: 900;
          color: rgb(var(--c-blue-mid)); line-height: 1; margin-bottom: 4px;
        }
        .sel-role-label { font-size: 13px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.1em; font-weight: 600; }
        .team-list { list-style: none; padding: 0; margin: 0; }
        .team-item {
          display: flex; align-items: center; gap: 12px;
          padding: 10px 0; border-bottom: 1px solid rgb(var(--c-veil) / 0.04);
          font-size: 14px;
        }
        .team-item:last-child { border-bottom: none; }
        .team-pos {
          width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0;
          background: rgb(var(--c-blue-mid) / 0.15); border: 1px solid rgb(var(--c-blue-mid) / 0.3);
          display: flex; align-items: center; justify-content: center;
          font-family: var(--font-display); font-size: 12px; font-weight: 700; color: rgb(var(--c-ink-soft));
        }
        .team-name { color: var(--text); font-weight: 500; }
        .team-name.highlight { color: rgb(var(--c-ink-soft)); font-weight: 700; }
        .confirm-btn {
          width: 100%; padding: 18px; border-radius: 14px;
          background: linear-gradient(135deg, #166534, #15803d);
          border: 1px solid rgb(var(--c-green) / 0.4);
          color: #fff; font-family: var(--font-display); font-size: 18px; font-weight: 800;
          cursor: pointer; transition: opacity 0.15s; margin-bottom: 12px;
          letter-spacing: -0.01em;
        }
        .confirm-btn:hover:not(:disabled) { opacity: 0.9; }
        .confirm-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .confirmed-banner {
          padding: 20px; border-radius: 12px; text-align: center; margin-bottom: 20px;
          background: rgb(var(--c-green) / 0.08); border: 1px solid rgb(var(--c-green) / 0.3);
        }
        .withdrawn-banner {
          padding: 20px; border-radius: 12px; text-align: center; margin-bottom: 20px;
          background: rgb(var(--c-red) / 0.08); border: 1px solid rgb(var(--c-red) / 0.3);
        }
        .withdraw-modal {
          position: fixed; inset: 0; background: rgba(0,0,0,0.7);
          display: flex; align-items: center; justify-content: center; z-index: 500; padding: 24px;
        }
        .withdraw-dialog {
          background: rgb(var(--c-panel-2)); border: 1px solid var(--border); border-radius: 16px;
          padding: 28px; max-width: 360px; width: 100%;
        }
      `}</style>

      {withdrawConfirm && (
        <div className="withdraw-modal" onClick={() => setWithdrawConfirm(false)}>
          <div className="withdraw-dialog" onClick={e => e.stopPropagation()}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: 'rgb(var(--c-red-soft))', marginBottom: 12 }}>
              Withdraw from Match?
            </div>
            <div style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 24, lineHeight: 1.6 }}>
              This will notify the coach that you are no longer available. Make sure you&apos;ve spoken to them first.
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                style={{ flex: 1, padding: '12px 0', borderRadius: 10, background: 'rgb(var(--c-red) / 0.15)', border: '1px solid rgb(var(--c-red) / 0.4)', color: 'rgb(var(--c-red-soft))', cursor: 'pointer', fontWeight: 700 }}
                disabled={withdrawing || readOnly}
                title={readOnly ? READ_ONLY_HINT : undefined}
                onClick={handleWithdraw}
              >
                {withdrawing ? 'Withdrawing…' : 'Yes, Withdraw'}
              </button>
              <button className="btn btn-ghost" style={{ padding: '12px 16px' }} onClick={() => setWithdrawConfirm(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="sel-wrap">
        <div className="sel-hero">
          <div className="container">
            <div className="sel-eyebrow">Team Selection</div>
            <h1 className="sel-title">
              {club.shortName} vs {match?.opponent?.canonical_name ?? '—'}
            </h1>
            <div className="sel-sub">
              {match && `${formatDate(match.match_date)} · ${formatTime(match.match_date)}`}
              {match?.ground?.name && ` · ${match.ground.name}`}
              {category && (
                <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 6, background: 'rgb(var(--c-blue-mid) / 0.15)', color: 'rgb(var(--c-ink-soft))', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  {category}
                </span>
              )}
            </div>
            {match && <FixtureActions match={match} />}
          </div>
        </div>

        <div className="sel-body">
          {actablePlayers.length > 1 && (
            <div className="player-switcher">
              {actablePlayers.map(p => (
                <button
                  key={p.id}
                  className={`player-tab${selectedPlayerId === p.id ? ' active' : ''}`}
                  onClick={() => selectPlayer(p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.3)', color: 'rgb(var(--c-red-soft))', fontSize: 13, marginBottom: 16 }}>
              {error}
            </div>
          )}

          {!selection ? (
            <div className="sel-card" style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 40, marginBottom: 8 }}>📋</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'rgb(var(--c-ink-strong))', marginBottom: 4 }}>
                Not Selected
              </div>
              <div style={{ fontSize: 14, color: 'var(--muted)' }}>
                Not selected for this match.
              </div>
            </div>
          ) : (
            <>
              {/* Position badge */}
              {selection.role === 'player' && selection.position && (
                <div className="sel-card" style={{ textAlign: 'center' }}>
                  <div className="sel-position">#{selection.position}</div>
                  <div className="sel-role-label">{ROLE_LABELS[selection.role] ?? selection.role}</div>
                </div>
              )}

              {selection.role !== 'player' && (
                <div className="sel-card" style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 36, marginBottom: 8 }}>
                    {selection.role === 'reserve' ? '🔄' : '🎯'}
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: 'rgb(var(--c-ink-soft))' }}>
                    {ROLE_LABELS[selection.role] ?? selection.role}
                  </div>
                </div>
              )}

              {/* Status */}
              {isWithdrawn ? (
                <div className="withdrawn-banner">
                  <div style={{ fontSize: 28, marginBottom: 8 }}>🚫</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'rgb(var(--c-red-soft))', marginBottom: 4 }}>
                    Withdrawn
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                    Withdrawn from this match. Contact the coach if this was a mistake.
                  </div>
                </div>
              ) : isConfirmed ? (
                <div className="confirmed-banner">
                  <div style={{ fontSize: 28, marginBottom: 8 }}>✅</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'rgb(var(--c-green-soft))', marginBottom: 4 }}>
                    Confirmed!
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                    The coach knows they&apos;ll be there.
                  </div>
                </div>
              ) : (
                <button
                  className="confirm-btn"
                  disabled={confirming || readOnly}
                  title={readOnly ? READ_ONLY_HINT : undefined}
                  onClick={handleConfirm}
                >
                  {confirming ? 'Confirming…' : "✅  CONFIRM I'LL PLAY"}
                </button>
              )}

              {membershipsOn && selectedPlayerId && (membershipRequired || membership[selectedPlayerId]) && (
                <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}>
                  Membership:{' '}
                  {membership[selectedPlayerId]?.is_member
                    ? `Active${membership[selectedPlayerId]?.valid_until ? ` until ${new Date(membership[selectedPlayerId].valid_until as string).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}`
                    : 'No active membership'}
                </div>
              )}

              {/* Withdraw link */}
              {!isWithdrawn && (
                <div style={{ textAlign: 'center', marginBottom: 24 }}>
                  <button
                    style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 13, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                    disabled={readOnly}
                    title={readOnly ? READ_ONLY_HINT : undefined}
                    onClick={() => setWithdrawConfirm(true)}
                  >
                    Withdraw from this match
                  </button>
                </div>
              )}
            </>
          )}

          {/* Team list */}
          {teammates.length > 0 && (
            <div className="sel-card">
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 16 }}>
                Selected XI
              </div>
              <ul className="team-list">
                {teammates.map(t => {
                  const isSelectedPlayer = t.player_id === selectedPlayerId
                  const name = t.name
                  return (
                    <li key={t.player_id} className="team-item">
                      <div className="team-pos" style={isSelectedPlayer ? { background: 'rgb(var(--c-blue-mid) / 0.3)', borderColor: 'rgb(var(--c-blue-mid))' } : {}}>
                        {t.position ?? '—'}
                      </div>
                      <span className={`team-name${isSelectedPlayer ? ' highlight' : ''}`}>
                        {name}
                      </span>
                      {t.role !== 'player' && (
                        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                          {ROLE_LABELS[t.role] ?? t.role}
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {match && <AnnouncedXi match={match} showList={false} refreshKey={teammates.length} />}

          <button
            className="btn btn-ghost"
            style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
            onClick={() => router.push('/dashboard')}
          >
            ← Back to Dashboard
          </button>
        </div>
      </div>
    </>
  )
}
