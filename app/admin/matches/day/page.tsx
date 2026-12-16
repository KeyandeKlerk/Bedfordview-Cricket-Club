'use client'
import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import NoTeamYet from '@/components/NoTeamYet'
import { useClubStatus, useModules, useSession } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { hasNoTeam, ownTeams } from '@/lib/coach-teams'
import { FRIENDLY } from '@/lib/cricket/fixture-input'
import { createOpponent, getClubSettings, getEntitlements, hasFeature, listCompetitions, listGrounds, listOpponents, listSeasons, listTeams } from '@/lib/db/club'
import type { Competition, Ground, Opponent, Season, TeamWithEntries } from '@/lib/db/club'
import { createFixtures, listMatchesBetween, type DayMatch } from '@/lib/db/cricket'
import { toDbError } from '@/lib/db/errors'
import { hasCapability } from '@/lib/db/session'
import { competitionsFor, newRow, rowFixture, rowProblem, type DayRow, type Shared, type Side } from '@/lib/fixture-day'
import { moduleOn } from '@/lib/modules'
import { createBrowserDb } from '@/lib/supabase/browser'

type Loaded = {
  season: Season; teams: TeamWithEntries[]; competitions: Competition[]; opponents: Opponent[]; grounds: Ground[]
  xiSize: number; scoringMode: 'club' | 'professional'
}

export default function FixtureDayPage() {
  const uid = useId()
  const router = useRouter()
  const session = useSession()
  const { readOnly } = useClubStatus()
  const scoringOn = moduleOn(useModules(), 'scoring')
  const isAdmin = hasCapability(session, 'admin')
  const [data, setData] = useState<Loaded | null>(null)
  const [noSeason, setNoSeason] = useState(false)
  const [rows, setRows] = useState<Record<string, DayRow>>({})
  const [date, setDate] = useState('')
  const [shared, setShared] = useState<Shared>({ opponentId: '', groundId: '', time: '', side: 'home' })
  const [existing, setExisting] = useState<{ date: string; matches: DayMatch[] }>({ date: '', matches: [] })
  const [newOpponent, setNewOpponent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const busy = useRef(false) // a second tap arrives before the disabled button is drawn

  useEffect(() => {
    async function load() {
      try {
        const db = createBrowserDb()
        const [seasons, teams, opponents, grounds, settings, ent] = await Promise.all([
          listSeasons(db), listTeams(db), listOpponents(db), listGrounds(db), getClubSettings(db), getEntitlements(db).catch(() => null),
        ])
        const season = seasons.find((s) => s.is_active)
        if (!season) { setNoSeason(true); return }
        const competitions = (await listCompetitions(db, { seasonId: season.id })).filter((c) => c.is_active)
        const active = teams.filter((t) => t.is_active)
        const pro = scoringOn && settings.default_scoring_mode === 'professional' && (!ent || hasFeature(ent, 'professional_scoring'))
        setRows((r) => ({ ...Object.fromEntries(active.map((t) => [t.id, newRow(t, competitions)])), ...r }))
        setData({ season, teams: active, competitions, opponents, grounds, xiSize: settings.default_xi_size, scoringMode: pro ? 'professional' : 'club' })
      } catch (e) { setError(toDbError(e).message) }
    }
    load()
  }, [scoringOn])

  useEffect(() => {
    if (!date) return
    let stale = false
    const from = new Date(`${date}T00:00`), to = new Date(from)
    to.setDate(to.getDate() + 1)
    listMatchesBetween(createBrowserDb(), from.toISOString(), to.toISOString())
      .then((matches) => { if (!stale) setExisting({ date, matches }) })
      .catch(() => {}) // only a note on the rows
    return () => { stale = true }
  }, [date])

  const teams = ownTeams(session, data?.teams ?? [])
  const ticked = teams.filter((t) => rows[t.id]?.on)
  const edit = (id: string, patch: Partial<DayRow>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }))

  async function addOpponent() {
    const name = newOpponent?.trim()
    if (!name || !data) return
    try {
      const added = await createOpponent(createBrowserDb(), { canonical_name: name })
      setData((d) => d && { ...d, opponents: [...d.opponents, added].sort((a, b) => a.canonical_name.localeCompare(b.canonical_name)) })
      setShared((s) => ({ ...s, opponentId: added.id }))
      setNewOpponent(null)
      setError(null)
    } catch (e) { setError(toDbError(e).message) }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!data || busy.current) return
    const problems = ticked.flatMap((t) => { const p = rowProblem(rows[t.id], shared); return p ? [`${t.name} ${p}.`] : [] })
    if (!date) problems.unshift('Choose the date.')
    if (problems.length > 0) { setError(problems.join(' ')); return }
    busy.current = true
    setSaving(true)
    setError(null)
    try {
      await createFixtures(createBrowserDb(), ticked.map((t) => rowFixture(t, rows[t.id], shared, date, data.competitions,
        { seasonId: data.season.id, xiSize: data.xiSize, scoringMode: data.scoringMode })))
      router.push('/admin/matches')
    } catch (err) {
      setError(`${toDbError(err).message} No fixtures were added.`)
      busy.current = false
      setSaving(false)
    }
  }

  const opponentName = (id: string) => data?.opponents.find((o) => o.id === id)?.canonical_name
  const groundName = (id: string) => data?.grounds.find((g) => g.id === id)?.name

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <style>{`
        .fd-label { font-size: 13px; color: var(--muted); margin-bottom: 6px; display: block; }
        .fd-in { width: 100%; min-height: 44px; padding: 8px 12px; background: var(--surface); border: 1px solid var(--border); border-radius: 4px; color: var(--text); font-size: 16px; box-sizing: border-box; }
        .fd-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); }
        .fd-panel { background: var(--panel); border: 1px solid var(--border); border-radius: 6px; padding: 16px; margin-bottom: 12px; }
        .fd-tick { display: flex; align-items: center; gap: 12px; min-height: 44px; cursor: pointer; font-weight: 700; }
        .fd-tick input { width: 20px; height: 20px; flex-shrink: 0; }
        .fd-note { font-size: 12px; color: var(--amber, rgb(var(--c-amber))); margin: 4px 0 0; }
      `}</style>
      <div className="page-hero"><div className="container">
        <div className="section-label"><Link href="/admin/matches">Matches</Link></div>
        <h1>Fixture Day</h1>
        <p style={{ marginTop: 12, fontSize: 15 }}>Add one day’s matches for several teams at once.</p>
      </div></div>

      <div className="container" style={{ maxWidth: 820, paddingTop: 32 }}>
        <NoTeamYet />
        {noSeason && <p style={{ color: 'var(--red)' }}>No active season found. {isAdmin ? <Link href="/admin/seasons">Create one first.</Link> : 'Ask an admin to create one.'}</p>}
        {data && teams.length === 0 && !hasNoTeam(session) && (
          <p data-testid="no-teams" style={{ color: 'var(--red)' }}>No teams yet. {isAdmin ? <><Link href="/admin/teams">Add them in Teams</Link> first.</> : 'Ask an admin to add them.'}</p>
        )}
        {!data && !noSeason && !error && <p style={{ color: 'var(--muted)' }}>Loading…</p>}

        {data && teams.length > 0 && (
          <form onSubmit={save} noValidate>
            <section className="fd-panel" aria-label="For every team">
              <div className="fd-grid">
                <div>
                  <label className="fd-label" htmlFor={`${uid}-date`}>Date *</label>
                  <input id={`${uid}-date`} className="fd-in" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
                <div>
                  <label className="fd-label" htmlFor={`${uid}-time`}>Start time</label>
                  <input id={`${uid}-time`} className="fd-in" type="time" value={shared.time} onChange={(e) => setShared({ ...shared, time: e.target.value })} />
                </div>
                <div>
                  <label className="fd-label" htmlFor={`${uid}-opp`}>Opponent</label>
                  <select id={`${uid}-opp`} className="fd-in" value={shared.opponentId} onChange={(e) => setShared({ ...shared, opponentId: e.target.value })}>
                    <option value="">Choose per team</option>
                    {data.opponents.map((o) => <option key={o.id} value={o.id}>{o.canonical_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="fd-label" htmlFor={`${uid}-ground`}>Ground</label>
                  <select id={`${uid}-ground`} className="fd-in" value={shared.groundId} onChange={(e) => setShared({ ...shared, groundId: e.target.value })}>
                    <option value="">Not set</option>
                    {data.grounds.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="fd-label" htmlFor={`${uid}-side`}>We are playing</label>
                  <select id={`${uid}-side`} className="fd-in" value={shared.side} onChange={(e) => setShared({ ...shared, side: e.target.value as Side })}>
                    <option value="home">Home</option>
                    <option value="away">Away</option>
                  </select>
                </div>
              </div>
              {isAdmin && (newOpponent === null ? (
                <button type="button" className="btn btn-ghost" style={{ marginTop: 12 }} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined} onClick={() => setNewOpponent('')}>+ New opponent</button>
              ) : (
                <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <input className="fd-in" style={{ flex: '1 1 180px', width: 'auto' }} aria-label="New opponent name" value={newOpponent} autoFocus maxLength={100}
                    onChange={(e) => setNewOpponent(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addOpponent() } }} />
                  <button type="button" className="btn btn-primary" onClick={addOpponent} disabled={readOnly}>Add</button>
                  <button type="button" className="btn btn-ghost" onClick={() => setNewOpponent(null)}>Cancel</button>
                </div>
              ))}
              <p style={{ fontSize: 12, color: 'var(--muted)', margin: '12px 0 0' }}>These apply to every team you tick. A team can have its own below.</p>
            </section>

            {teams.map((t) => {
              const row = rows[t.id]
              const plays = existing.date === date ? existing.matches.filter((m) => m.team_id === t.id) : []
              const id = `${uid}-${t.id}`
              return (
                <section key={t.id} className="fd-panel" aria-label={t.name}>
                  <label className="fd-tick">
                    <input type="checkbox" checked={row.on} onChange={(e) => edit(t.id, { on: e.target.checked })} />
                    <span>{t.name} <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 13 }}>({t.age_group ?? t.category})</span></span>
                  </label>
                  {plays.length > 0 && <p className="fd-note">Already plays {plays.map((m) => m.opponent.canonical_name).join(' and ')} on this day.</p>}
                  {row.on && (
                    <div className="fd-grid" style={{ marginTop: 12 }}>
                      <div>
                        <label className="fd-label" htmlFor={`${id}-comp`}>Competition *</label>
                        <select id={`${id}-comp`} className="fd-in" value={row.competitionId} onChange={(e) => edit(t.id, { competitionId: e.target.value })}>
                          <option value="">Choose…</option>
                          {competitionsFor(t, data.competitions).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.overs_per_innings} ov)</option>)}
                          <option value={FRIENDLY}>Friendly (20 ov)</option>
                        </select>
                      </div>
                      <div>
                        <label className="fd-label" htmlFor={`${id}-opp`}>Opponent *</label>
                        <select id={`${id}-opp`} className="fd-in" value={row.opponentId ?? ''} onChange={(e) => edit(t.id, { opponentId: e.target.value || null })}>
                          <option value="">{shared.opponentId ? `${opponentName(shared.opponentId)} (as above)` : 'Choose…'}</option>
                          {data.opponents.filter((o) => o.id !== shared.opponentId || row.opponentId === o.id).map((o) => <option key={o.id} value={o.id}>{o.canonical_name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="fd-label" htmlFor={`${id}-ground`}>Ground</label>
                        <select id={`${id}-ground`} className="fd-in" value={row.groundId === null ? 'shared' : row.groundId} onChange={(e) => edit(t.id, { groundId: e.target.value === 'shared' ? null : e.target.value })}>
                          <option value="shared">{shared.groundId ? `${groundName(shared.groundId)} (as above)` : 'Not set'}</option>
                          {shared.groundId && <option value="">Not set</option>}
                          {data.grounds.filter((g) => g.id !== shared.groundId || row.groundId === g.id).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="fd-label" htmlFor={`${id}-time`}>Start time *</label>
                        <input id={`${id}-time`} className="fd-in" type="time" value={row.time ?? shared.time} onChange={(e) => edit(t.id, { time: e.target.value })}
                          onBlur={() => { if (row.time === '') edit(t.id, { time: null }) }} />
                      </div>
                      <div>
                        <label className="fd-label" htmlFor={`${id}-side`}>We are playing</label>
                        <select id={`${id}-side`} className="fd-in" value={row.side ?? shared.side} onChange={(e) => edit(t.id, { side: e.target.value as Side })}>
                          <option value="home">Home</option>
                          <option value="away">Away</option>
                        </select>
                      </div>
                    </div>
                  )}
                </section>
              )
            })}

            {error && <div role="alert" style={{ color: 'var(--red)', margin: '16px 0', fontSize: 14 }}>{error}</div>}
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, fontSize: 16 }}
              disabled={saving || readOnly || ticked.length === 0} title={readOnly ? READ_ONLY_HINT : undefined}>
              {saving ? 'Adding…' : ticked.length === 0 ? 'Tick the teams that play' : `Add ${ticked.length} ${ticked.length === 1 ? 'fixture' : 'fixtures'}`}
            </button>
          </form>
        )}
        {error && !data && <div role="alert" style={{ color: 'var(--red)' }}>{error}</div>}
      </div>
    </div>
  )
}
