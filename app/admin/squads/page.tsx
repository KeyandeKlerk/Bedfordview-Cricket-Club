'use client'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession, useWords } from '@/components/layout/SessionProvider'
import NoTeamYet from '@/components/NoTeamYet'
import { hasNoTeam, ownTeams } from '@/lib/coach-teams'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { listSeasons, listTeams, type Season, type TeamWithEntries } from '@/lib/db/club'
import { toDbError } from '@/lib/db/errors'
import { allPages } from '@/lib/db/paging'
import { listPlayersAdmin, type Player } from '@/lib/db/people'
import { listTeamSquad, saveSquad } from '@/lib/db/squads'
import { eligibleForCategory } from '@/lib/selection'

const fullName = (p: Player) => `${p.first_name} ${p.last_name}`
const players = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`
const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every(x => b.has(x))

export default function SquadsPage() {
  const w = useWords()
  const params = useSearchParams()
  const [wantedTeam] = useState(() => params.get('team')) // only where to start: a later link must not drop unsaved ticks
  const { readOnly } = useClubStatus()
  const session = useSession()
  const [coach] = useState({ coachedTeamIds: session.coachedTeamIds }) // as the page opened: a refresh must not drop unsaved ticks
  const [confirmDialog, confirm] = useConfirm()
  const [teams, setTeams] = useState<TeamWithEntries[]>([])
  const [seasons, setSeasons] = useState<Season[]>([])
  const [pool, setPool] = useState<Player[]>([])
  const [teamId, setTeamId] = useState('')
  const [seasonId, setSeasonId] = useState('')
  const [loaded, setLoaded] = useState<{ key: string; now: string[]; previous: string[] } | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const db = createBrowserDb()
    const all = (status: 'active' | 'pending') => allPages(page => listPlayersAdmin(db, { status, page }))
    Promise.all([listTeams(db), listSeasons(db), all('active'), all('pending')])
      .then(([allTeams, seasonRows, active, inactive]) => {
        const teamRows = ownTeams(coach, allTeams)
        // Retired teams last: one may still have an open availability request, which goes by its squad.
        const playing = teamRows.filter(t => t.is_active)
        setTeams([...playing, ...teamRows.filter(t => !t.is_active)])
        setSeasons([...seasonRows].sort((a, b) => b.start_date.localeCompare(a.start_date)))
        setPool([...active, ...inactive].sort((a, b) => fullName(a).localeCompare(fullName(b))))
        setTeamId((teamRows.find(t => t.id === wantedTeam) ?? playing[0] ?? teamRows[0])?.id ?? '')
        setSeasonId((seasonRows.find(s => s.is_active) ?? seasonRows[0])?.id ?? '')
      })
      .catch(e => setError(toDbError(e).message))
      .finally(() => setLoading(false))
  }, [wantedTeam, coach])

  const team = teams.find(t => t.id === teamId)
  const at = seasons.findIndex(s => s.id === seasonId)
  const before = at >= 0 ? seasons[at + 1] : undefined
  const beforeId = before?.id
  const key = `${teamId}:${seasonId}`
  // Null = this team's squad is not read (yet), so it must not be saved over.
  const saved = loaded?.key === key ? new Set(loaded.now) : null
  const previous = loaded?.key === key ? loaded.previous : []

  useEffect(() => {
    if (!teamId || !seasonId) return
    let stale = false
    const db = createBrowserDb()
    Promise.all([listTeamSquad(db, teamId, seasonId), beforeId ? listTeamSquad(db, teamId, beforeId) : []])
      .then(([now, then]) => {
        if (stale) return
        setLoaded({ key: `${teamId}:${seasonId}`, now, previous: then }); setTicked(new Set(now))
      })
      .catch(e => { if (!stale) setError(toDbError(e).message) })
    return () => { stale = true }
  }, [teamId, seasonId, beforeId])

  // Archived players and adults in a junior team are not offered, and leave the squad at the next save.
  const offered = team ? pool.filter(p => eligibleForCategory(p, team.category) && (p.is_active || !!saved?.has(p.id))) : []
  const picked = offered.filter(p => ticked.has(p.id)).map(p => p.id)
  const changed = saved !== null && !same(new Set(picked), saved)
  const copyable = offered.filter(p => previous.includes(p.id)).map(p => p.id)
  const shown = offered.filter(p => fullName(p).toLowerCase().includes(search.trim().toLowerCase()))

  async function leaveFor(go: () => void) {
    if (saved && !same(ticked, saved) && !(await confirm({ message: 'Leave without saving this squad?', confirmLabel: 'Leave', danger: true }))) return
    setLoaded(null); setTicked(new Set()); setError(null); setMessage(null); setSearch('')
    go()
  }

  function toggle(id: string) {
    setMessage(null)
    setTicked(prev => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  async function save() {
    if (!loaded || loaded.key !== key) return
    setBusy(true); setError(null); setMessage(null)
    try {
      const db = createBrowserDb()
      const n = await saveSquad(db, teamId, seasonId, picked, loaded.now)
      setLoaded({ ...loaded, now: picked })
      setMessage(`Saved: ${players(n)}.`)
      // Another coach may have changed it too: show what the server has.
      const now = await listTeamSquad(db, teamId, seasonId)
      setLoaded({ ...loaded, now }); setTicked(new Set(now))
    } catch (e) { setError(toDbError(e).message) }
    setBusy(false)
  }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 110 }}>
      <style>{`
        .sq-pick { display: grid; grid-template-columns: 1fr; gap: 12px; margin-bottom: 16px; }
        @media (min-width: 640px) { .sq-pick { grid-template-columns: 1fr 1fr; } }
        .sq-pick label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
        .sq-field { width: 100%; padding: 8px 12px; min-height: 44px; background: var(--surface); border: 1px solid var(--border); border-radius: 4px; color: var(--text); font-size: 16px; }
        .sq-row { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 6px 12px; border-bottom: 1px solid var(--border); cursor: pointer; }
        .sq-row input { width: 20px; height: 20px; flex-shrink: 0; }
        .sq-bar { position: fixed; left: 0; right: 0; bottom: 0; background: var(--panel); border-top: 1px solid var(--border); padding: 12px 0 calc(12px + env(safe-area-inset-bottom)); z-index: 20; }
        .sq-bar .container { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
      `}</style>
      {confirmDialog}
      <div className="page-hero"><div className="container"><div className="section-label">Admin</div><h1>Squads</h1></div></div>
      <div className="container" style={{ paddingTop: 32, maxWidth: 720 }}>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 0 }}>
          Who usually plays for each team. The squad is listed first when you pick a side, and you can ask only that team for availability. You can still pick anyone.
        </p>
        <NoTeamYet />
        {error && <p role="alert" style={{ color: 'var(--red)', fontSize: 14 }}>{error}</p>}
        {loading ? <p style={{ color: 'var(--muted)' }}>Loading...</p> : !teams.length || !seasons.length ? (
          !error && !hasNoTeam(coach) && <p style={{ color: 'var(--muted)' }}>A squad needs a team and a season. An admin can add them.</p>
        ) : (
          <>
            <div className="sq-pick">
              <label>Team
                <select className="sq-field" value={teamId} disabled={busy} onChange={e => { const v = e.target.value; void leaveFor(() => setTeamId(v)) }}>
                  {teams.map(t => <option key={t.id} value={t.id}>{t.name}{t.category === 'junior' ? ' (junior)' : ''}{t.is_active ? '' : ' (retired)'}</option>)}
                </select>
              </label>
              <label>Season
                <select className="sq-field" value={seasonId} disabled={busy} onChange={e => { const v = e.target.value; void leaveFor(() => setSeasonId(v)) }}>
                  {seasons.map(s => <option key={s.id} value={s.id}>{s.name}{s.is_active ? ' (current)' : ''}</option>)}
                </select>
              </label>
            </div>
            {saved && (
              <>
                {before && copyable.length > 0 && ticked.size === 0 && (
                  <button className="btn btn-ghost" style={{ marginBottom: 16 }} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined}
                    onClick={() => { setTicked(new Set(copyable)); list.current?.focus() }}>Copy the {before.name} squad</button>
                )}
                {offered.length > 10 && (
                  <input className="sq-field" type="search" aria-label="Find a player" placeholder="Find a player" value={search}
                    onChange={e => setSearch(e.target.value)} style={{ marginBottom: 12 }} />
                )}
                {offered.length === 0 && <p style={{ color: 'var(--muted)' }}>{team?.category === 'junior' ? `The ${w.org} has no active junior players yet.` : `The ${w.org} has no active players yet.`}</p>}
                {offered.length > 0 && shown.length === 0 && <p style={{ color: 'var(--muted)' }}>No player matches that name.</p>}
                <div ref={list} role="group" aria-label="Players" tabIndex={-1} style={{ outline: 'none' }}>
                {shown.map(p => (
                  <label key={p.id} className="sq-row" title={readOnly ? READ_ONLY_HINT : undefined}>
                    <input type="checkbox" checked={ticked.has(p.id)} onChange={() => toggle(p.id)} disabled={readOnly || busy} />
                    <span style={{ flex: 1 }}>{fullName(p)} </span>
                    {p.is_junior && team?.category !== 'junior' && <span className="badge badge-green">Junior</span>}
                    {!p.is_active && <span className="badge badge-muted">Not active</span>}
                  </label>
                ))}
                </div>
              </>
            )}
            {!saved && !error && <p style={{ color: 'var(--muted)' }}>Loading...</p>}
          </>
        )}
      </div>
      <div className="sq-bar">
        <div className="container" style={{ maxWidth: 720 }}>
          <span role="status" style={{ fontSize: 14, color: 'var(--muted)' }}>{message ?? (saved ? `${players(picked.length)} ticked${changed ? ', not saved' : ''}` : '')}</span>
          <button className="btn btn-primary" onClick={save} disabled={readOnly || busy || !changed} title={readOnly ? READ_ONLY_HINT : undefined}>{busy ? 'Saving…' : 'Save squad'}</button>
        </div>
      </div>
    </div>
  )
}
