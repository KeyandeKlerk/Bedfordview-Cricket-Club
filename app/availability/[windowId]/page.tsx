'use client'
import { matchLabel } from '@/lib/cricket/match-label'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClub, useSession, useClubStatus, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import {
  getMyAvailability, getWindow, listWindowMatches, submitAvailability, submitMatchAvailability,
  type AvailabilityWindow, type PlayerAvailability, type WindowMatch,
} from '@/lib/db/availability'
import { MatchAnswerCards } from './_components/MatchAnswerCards'
import { listMyDependants } from '@/lib/db/people'
import { askedMatches } from '@/lib/availability-asked'
import { listAsked, listPlayerTeams } from '@/lib/db/squads'
import { toDbError } from '@/lib/db/errors'

type Window = AvailabilityWindow

interface ExistingResponse {
  status: 'available' | 'unavailable' | 'tentative'
  note: string | null
}

interface ActablePlayer {
  id: string
  name: string
}

type Status = 'available' | 'unavailable' | 'tentative'

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })
}

function deadlineCountdown(deadline: string) {
  const diff = new Date(deadline).getTime() - Date.now()
  if (diff <= 0) return { label: 'Deadline passed', urgent: false, expired: true }
  const hours = Math.floor(diff / 3600000)
  const mins = Math.floor((diff % 3600000) / 60000)
  if (hours < 2) return { label: `${hours}h ${mins}m left`, urgent: true, expired: false }
  if (hours < 24) return { label: `${hours}h left`, urgent: true, expired: false }
  const days = Math.floor(hours / 24)
  return { label: `${days}d ${hours % 24}h left`, urgent: false, expired: false }
}

export default function AvailabilityPage() {
  const w = useWords()
  const { windowId } = useParams<{ windowId: string }>()
  const router = useRouter()
  const session = useSession()
  const club = useClub()
  const { readOnly } = useClubStatus()

  const [window, setWindow] = useState<Window | null>(null)
  const [allMatches, setMatches] = useState<WindowMatch[]>([])
  const [squadRows, setSquadRows] = useState<{ player_id: string; team_id: string }[]>([])
  const [actablePlayers, setActablePlayers] = useState<ActablePlayer[]>([])
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [rows, setRows] = useState<PlayerAvailability[]>([]) // own + dependants' rows: whole-window (match_id null) and per match
  const [busy, setBusy] = useState<{ matchId: string | null; status: Status } | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  // Only the matches the chosen player is asked about. Some hidden = every answer is given per match, never for all of them.
  const matches = askedMatches(allMatches, window?.team_ids ?? null, new Set(squadRows.filter(r => r.player_id === selectedPlayerId).map(r => r.team_id)))
  const perMatch = matches.length > 0 && matches.length < allMatches.length
  const [notAsked, setNotAsked] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<Status | null>(null)
  const [note, setNote] = useState('')
  const [showNote, setShowNote] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [countdown, setCountdown] = useState({ label: '', urgent: false, expired: false })

  useEffect(() => {
    if (!session.userId) { router.push('/login'); return }
    async function load() {
      try {
        const db = createBrowserDb()
        const [win, winMatches, deps] = await Promise.all([
          getWindow(db, windowId),
          listWindowMatches(db, windowId),
          listMyDependants(db),
        ])
        if (!win) { router.push('/dashboard'); return }
        setWindow(win)
        setCountdown(deadlineCountdown(win.deadline))
        setMatches(winMatches)

        let players: ActablePlayer[] = []
        if (session.playerId) players.push({ id: session.playerId, name: 'You' })
        for (const p of deps.filter(d => d.user_id == null)) players.push({ id: p.id, name: `${p.first_name} ${p.last_name}` })

        // Sent to some teams only: answer for those who were asked. If that is nobody here, say so but still take an answer.
        if (win.team_ids && players.length) {
          const ids = players.map(p => p.id)
          const [askedRows, teamRows] = await Promise.all([listAsked(db, [win.id], ids), listPlayerTeams(db, win.season_id, ids)])
          setSquadRows(teamRows)
          const asked = new Set(askedRows.map(r => r.player_id))
          if (asked.size) players = players.filter(p => asked.has(p.id))
          else setNotAsked(true)
        }
        setActablePlayers(players)
        if (players.length === 0) { setLoading(false); return }
        setSelectedPlayerId(players[0].id)

        const resp = await getMyAvailability(db, windowId)
        setRows(resp)
        setNote(resp.find(r => r.player_id === players[0].id && r.match_id == null)?.note ?? '')
      } catch (e) {
        setError(toDbError(e).message)
      }
      setLoading(false)
    }
    load()
  }, [windowId, router, session.userId, session.playerId])

  // Update countdown every minute
  useEffect(() => {
    if (!window) return
    const interval = setInterval(() => setCountdown(deadlineCountdown(window.deadline)), 60000)
    return () => clearInterval(interval)
  }, [window])

  function selectPlayer(playerId: string) {
    setSelectedPlayerId(playerId)
    setNote(rows.find(r => r.player_id === playerId && r.match_id == null)?.note ?? '')
    setShowNote(false)
    setError(null)
    setSavedMsg(null)
  }

  // Mirrors the server: a whole-window answer replaces the player's per-match answers; a match answer upserts one row.
  function applyRow(playerId: string, matchId: string | null, status: Status, noteText: string | null) {
    setRows(prev => {
      const kept = prev.filter(r => !(r.player_id === playerId && (matchId === null ? true : r.match_id === matchId)))
      const old = prev.find(r => r.player_id === playerId && r.match_id === matchId)
      const now = new Date().toISOString()
      const row = { ...(old ?? { id: crypto.randomUUID(), window_id: windowId, player_id: playerId, match_id: matchId, submitted_by: session.userId, submitted_at: now }), status, note: noteText, updated_at: now } as PlayerAvailability
      return [...kept, row]
    })
  }

  async function submitFor(matchId: string | null, status: Status, noteText: string) {
    if (!selectedPlayerId || !window) return
    setBusy({ matchId, status }); setError(null); setSavedMsg(null)
    try {
      const db = createBrowserDb()
      const n = noteText.trim()
      if (matchId === null) await submitAvailability(db, windowId, selectedPlayerId, status, n || undefined)
      else await submitMatchAvailability(db, windowId, selectedPlayerId, matchId, status, n || undefined)
      applyRow(selectedPlayerId, matchId, status, n || null)
      const m = matches.find(x => x.id === matchId)
      setSavedMsg(`Saved: ${m ? `${formatDate(m.match_date)} vs ${m.opponent?.canonical_name ?? 'Unknown'}` : 'all matches'} — ${status}.`)
    } catch (e) {
      const err = toDbError(e)
      setError(err.message)
      if (err.code === 'DEADLINE_PASSED') setCountdown(c => ({ ...c, label: 'Deadline passed', urgent: false, expired: true }))
    }
    setBusy(null)
  }

  async function submit(status: Status) {
    if (!selectedPlayerId || !window) return
    setSaving(status); setError(null)
    try {
      const only = perMatch ? matches[0].id : null
      const db = createBrowserDb()
      if (only) await submitMatchAvailability(db, windowId, selectedPlayerId, only, status, note.trim() || undefined)
      else await submitAvailability(db, windowId, selectedPlayerId, status, note.trim() || undefined)
      applyRow(selectedPlayerId, only, status, note.trim() || null)
    } catch (e) {
      const err = toDbError(e)
      setError(err.message)
      if (err.code === 'DEADLINE_PASSED') setCountdown(c => ({ ...c, label: 'Deadline passed', urgent: false, expired: true }))
    }
    setSaving(null)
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
        You need a {w.person} profile before submitting availability. Create or claim one from your dashboard.
      </div>
      {error && <div role="alert" style={{ fontSize: 13, color: 'var(--red)', textAlign: 'center', maxWidth: 300 }}>{error}</div>}
      <button className="btn btn-primary" onClick={() => router.push('/dashboard')}>
        Go to Dashboard →
      </button>
    </div>
  )

  const isExpired = countdown.expired
  const myRows = rows.filter(r => r.player_id === selectedPlayerId)
  const multi = matches.length >= 2
  // One match (or none): a single question. The one match's own answer, else the whole-window answer.
  const existingRow = (matches.length === 1 ? myRows.find(r => r.match_id === matches[0].id) : undefined) ?? myRows.find(r => r.match_id == null)
  const existing: ExistingResponse | undefined = existingRow ? { status: existingRow.status as Status, note: existingRow.note } : undefined
  const saved = existing?.status ?? null

  const STATUS_CONFIG: Record<Status, { label: string; emoji: string; bg: string; border: string; activeBg: string }> = {
    available: {
      label: 'Available',
      emoji: '✅',
      bg: 'rgb(var(--c-green) / 0.05)',
      border: 'rgb(var(--c-green) / 0.25)',
      activeBg: 'rgb(var(--c-green) / 0.15)',
    },
    tentative: {
      label: 'Tentative',
      emoji: '❓',
      bg: 'rgb(var(--c-yellow) / 0.05)',
      border: 'rgb(var(--c-yellow) / 0.25)',
      activeBg: 'rgb(var(--c-yellow) / 0.15)',
    },
    unavailable: {
      label: 'Unavailable',
      emoji: '❌',
      bg: 'rgb(var(--c-red) / 0.05)',
      border: 'rgb(var(--c-red) / 0.25)',
      activeBg: 'rgb(var(--c-red) / 0.15)',
    },
  }

  return (
    <>
      <style>{`
        .avail-wrap { min-height: 100vh; padding-bottom: 60px; }
        .avail-hero {
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 100%);
          border-bottom: 1px solid var(--border);
          padding: calc(var(--nav-h) + 32px) 0 32px;
          margin-bottom: 32px;
        }
        .avail-eyebrow {
          font-family: var(--font-display); font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase; color: var(--accent-text);
          margin-bottom: 10px; display: flex; align-items: center; gap: 10px;
        }
        .avail-eyebrow::before { content:''; display:inline-block; width:20px; height:1px; background:var(--accent-text); }
        .avail-title {
          font-family: var(--font-display); font-size: clamp(22px,4vw,36px);
          font-weight: 800; color: rgb(var(--c-ink-strong)); margin: 0 0 8px;
        }
        .avail-dates { font-size: 14px; color: var(--muted); margin-bottom: 12px; }
        .deadline-pill {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 600;
        }
        .avail-body { max-width: 480px; margin: 0 auto; padding: 0 20px; }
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
        .status-btn {
          width: 100%; padding: 20px 16px; border-radius: 14px;
          border: 2px solid; cursor: pointer; margin-bottom: 12px;
          display: flex; align-items: center; gap: 16px;
          font-family: var(--font-display); font-size: 20px; font-weight: 800;
          transition: all 0.15s; background: none; text-align: left;
          letter-spacing: -0.01em;
        }
        .status-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .status-btn .emoji { font-size: 28px; flex-shrink: 0; }
        .saved-banner {
          padding: 16px 20px; border-radius: 12px; margin-bottom: 24px;
          background: rgb(var(--c-blue-mid) / 0.08); border: 1px solid rgb(var(--c-blue-mid) / 0.25);
          font-size: 14px; color: var(--muted);
        }
        .note-toggle {
          background: none; border: none; cursor: pointer;
          color: var(--accent-text); font-size: 13px; padding: 0;
          margin-bottom: 16px; display: flex; align-items: center; gap: 6px;
        }
        .note-area {
          width: 100%; min-height: 80px; resize: vertical;
          background: rgb(var(--c-veil) / 0.03); border: 1px solid var(--border);
          border-radius: 10px; color: var(--text); font-size: 14px;
          padding: 12px; font-family: inherit; box-sizing: border-box;
          margin-bottom: 16px;
        }
        .note-area:focus { outline: none; border-color: rgb(var(--c-blue-mid) / 0.5); }
        .expired-banner {
          padding: 20px; border-radius: 12px; margin-bottom: 24px; text-align: center;
          background: rgb(var(--c-red) / 0.08); border: 1px solid rgb(var(--c-red) / 0.3);
          font-size: 14px; color: rgb(var(--c-red-soft));
        }
        .matches-section {
          margin-bottom: 28px;
        }
        .ma-wrap { display: flex; flex-direction: column; gap: 12px; }
        .ma-progress { font-size: 12px; color: var(--muted); }
        .ma-card { padding: 14px; border-radius: 12px; border: 1px solid var(--border); background: rgb(var(--c-veil) / 0.02); }
        .ma-card-head { margin-bottom: 10px; }
        .ma-card-title { font-family: var(--font-display); font-size: 15px; font-weight: 700; color: rgb(var(--c-ink-strong)); }
        .ma-card-meta, .ma-hint { font-size: 12px; color: var(--muted); margin-top: 3px; }
        .ma-hint { margin: 8px 0 0; }
        .ma-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
        .ma-option {
          min-height: 48px; padding: 6px 4px; border-radius: 10px; cursor: pointer; border: 2px solid var(--border);
          background: rgb(var(--c-veil) / 0.02); color: rgb(var(--c-ink-strong)); font-size: 12px; font-weight: 700;
          display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; line-height: 1.15;
        }
        .ma-option:disabled { opacity: 0.5; cursor: not-allowed; }
        .ma-option.active.ma-available { background: rgb(var(--c-green) / 0.15); border-color: rgb(var(--c-green) / 0.7); }
        .ma-option.active.ma-tentative { background: rgb(var(--c-yellow) / 0.15); border-color: rgb(var(--c-yellow) / 0.7); }
        .ma-option.active.ma-unavailable { background: rgb(var(--c-red) / 0.15); border-color: rgb(var(--c-red) / 0.7); }
        .ma-note { display: flex; gap: 8px; margin-top: 10px; align-items: center; flex-wrap: wrap; }
        .ma-note-input {
          flex: 1 1 140px; min-width: 0; min-height: 44px; box-sizing: border-box; padding: 8px 10px; border-radius: 10px;
          background: rgb(var(--c-veil) / 0.03); border: 1px solid var(--border); color: var(--text); font: inherit; font-size: 14px;
        }
        .ma-note-input:focus { outline: none; border-color: rgb(var(--c-blue-mid) / 0.5); }
        .ma-note-save { min-height: 44px; }
        .matches-label {
          font-family: var(--font-display); font-size: 10px; font-weight: 700;
          letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted);
          margin-bottom: 10px; display: flex; align-items: center; gap: 10px;
        }
        .matches-label::after { content: ''; flex: 1; height: 1px; background: var(--border); }
        .match-row {
          display: flex; align-items: center; gap: 12px;
          padding: 12px 14px; border-radius: 10px;
          background: rgb(var(--c-veil) / 0.02); border: 1px solid var(--border);
          margin-bottom: 8px;
        }
        .match-row-info { flex: 1; min-width: 0; }
        .match-row-vs {
          font-family: var(--font-display); font-size: 14px; font-weight: 700;
          color: var(--text); letter-spacing: -0.01em;
        }
        .match-row-meta {
          font-size: 12px; color: var(--muted); margin-top: 3px;
          display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
        }
      `}</style>

      <div className="avail-wrap">
        <div className="avail-hero">
          <div className="container">
            <div className="avail-eyebrow">Availability</div>
            <h1 className="avail-title">{window?.title}</h1>
            <div className="avail-dates">
              {window && `${formatDate(window.starts_on)} — ${formatDate(window.ends_on)}`}
            </div>
            <div
              className="deadline-pill"
              style={{
                background: countdown.urgent ? 'rgb(var(--c-red) / 0.15)' : 'rgb(var(--c-veil) / 0.06)',
                border: `1px solid ${countdown.urgent ? 'rgb(var(--c-red) / 0.4)' : 'var(--border)'}`,
                color: countdown.urgent ? 'rgb(var(--c-red-soft))' : 'var(--muted)',
              }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
              </svg>
              {countdown.label}
            </div>
          </div>
        </div>

        <div className="avail-body">
          {notAsked && (
            <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 0 }}>This request was sent to other teams. You can still answer if you would like to play.</p>
          )}

          {(actablePlayers.length > 1 || actablePlayers[0].name !== 'You') && (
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

          {isExpired && (
            <div className="expired-banner">
              The deadline for this window has passed. Responses are now locked.
            </div>
          )}

          {multi && !isExpired && (
            <div className="saved-banner" role="status" aria-live="polite">
              {savedMsg ?? (perMatch ? 'Answer for each match.' : 'Answer for each match, or use All matches.') + ' You can change them anytime before the deadline.'}
            </div>
          )}

          {!multi && saved && !isExpired && (
            <div className="saved-banner">
              <strong style={{ color: 'rgb(var(--c-ink-soft))' }}>Response saved.</strong> You can change it anytime before the deadline.
            </div>
          )}

          {error && (
            <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.3)', color: 'rgb(var(--c-red-soft))', fontSize: 13, marginBottom: 16 }}>
              {error}
            </div>
          )}

          {!multi && matches.length > 0 && (
            <div className="matches-section">
              <div className="matches-label">{multi ? 'Matches' : 'Match'}</div>
              {matches.map(match => {
                const category = match.team.category
                return (
                  <div key={match.id} className="match-row">
                    <div className="match-row-info">
                      <div className="match-row-vs">
                        {club.shortName} vs {match.opponent?.canonical_name ?? 'Unknown'}
                      </div>
                      <div className="match-row-meta">
                        <span>{formatDate(match.match_date)}</span>
                        {category && (
                          <span className={`badge ${category === 'senior' ? 'badge-blue' : 'badge-gold'}`} style={{ fontSize: 10 }}>
                            {category.charAt(0).toUpperCase() + category.slice(1)}
                          </span>
                        )}
                        <span className="badge badge-muted" style={{ fontSize: 10 }}>{matchLabel(match)}</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {multi && (
            <MatchAnswerCards
              key={selectedPlayerId ?? ''}
              matches={matches}
              offerAll={!perMatch}
              shortName={club.shortName}
              rows={myRows}
              disabled={isExpired}
              readOnly={readOnly}
              busy={busy}
              onAnswer={submitFor}
            />
          )}

          {!multi && (
            <>
          <div style={{ marginBottom: 8 }}>
            {((['available', 'tentative', 'unavailable'] as Status[])).map(status => {
              const cfg = STATUS_CONFIG[status]
              const isActive = saved === status
              const isLoading = saving === status
              return (
                <button
                  key={status}
                  className="status-btn"
                  disabled={isExpired || readOnly || saving !== null}
                  title={readOnly ? READ_ONLY_HINT : undefined}
                  onClick={() => submit(status)}
                  style={{
                    background: isActive ? cfg.activeBg : cfg.bg,
                    borderColor: isActive ? cfg.border.replace('0.25', '0.7') : cfg.border,
                    color: 'rgb(var(--c-ink-strong))',
                    opacity: isExpired ? 0.5 : 1,
                  }}
                >
                  <span className="emoji">{isLoading ? '…' : cfg.emoji}</span>
                  <span>{cfg.label}</span>
                  {isActive && (
                    <svg style={{ marginLeft: 'auto', flexShrink: 0 }} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgb(var(--c-green-soft))" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  )}
                </button>
              )
            })}
          </div>

          {!isExpired && (
            <>
              <button className="note-toggle" onClick={() => setShowNote(s => !s)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
                {showNote ? 'Hide note' : existing?.note ? 'Edit note' : 'Add a note (optional)'}
              </button>

              {showNote && (
                <>
                  <textarea
                    className="note-area"
                    aria-label="Availability note" placeholder="e.g. Available from 12pm, or can make Saturday only…"
                    value={note}
                    onChange={e => setNote(e.target.value)}
                  />
                  {saved && (
                    <button
                      className="btn btn-primary"
                      style={{ width: '100%', justifyContent: 'center' }}
                      disabled={readOnly || saving !== null}
                      title={readOnly ? READ_ONLY_HINT : undefined}
                      onClick={() => submit(saved)}
                    >
                      Save Note
                    </button>
                  )}
                </>
              )}
            </>
          )}

          {existing?.note && !showNote && (
            <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgb(var(--c-veil) / 0.03)', border: '1px solid var(--border)', fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>
              <span style={{ color: 'rgb(var(--c-ink-soft))', fontWeight: 600 }}>Your note: </span>
              {existing.note}
            </div>
          )}

            </>
          )}

          <button
            className="btn btn-ghost"
            style={{ width: '100%', justifyContent: 'center', marginTop: 32 }}
            onClick={() => router.push('/dashboard')}
          >
            ← Back to Dashboard
          </button>
        </div>
      </div>
    </>
  )
}
