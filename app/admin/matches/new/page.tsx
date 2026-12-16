'use client'
import { useEffect, useState, useId } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useModules, useSession, useWords } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { hasCapability } from '@/lib/db/session'
import { createFixture } from '@/lib/db/cricket'
import { createOpponent, getClubSettings, getEntitlements, hasFeature, listCompetitions, listGrounds, listOpponents, listSeasons, listTeams } from '@/lib/db/club'
import type { Competition, Ground, Opponent, Season, TeamWithEntries } from '@/lib/db/club'
import NoTeamYet from '@/components/NoTeamYet'
import { hasNoTeam, ownTeams } from '@/lib/coach-teams'
import FeatureUnavailable from '@/components/FeatureUnavailable'

const FRIENDLY = 'friendly'

export default function NewMatchPage() {
  const w = useWords()
  const uid = useId()
  const router = useRouter()
  const session = useSession()
  const { readOnly } = useClubStatus()
  const isAdmin = hasCapability(session, 'admin')
  const [seasons, setSeasons]           = useState<Season[]>([])
  const [competitions, setCompetitions] = useState<Competition[]>([])
  const [competitionsSeason, setCompetitionsSeason] = useState('') // the season the list was loaded for
  const [opponents, setOpponents]       = useState<Opponent[]>([])
  const [opponentsLoaded, setOpponentsLoaded] = useState(false)
  const [grounds, setGrounds]           = useState<Ground[]>([])
  const [seasonId, setSeasonId]           = useState('')
  const [competitionId, setCompetitionId] = useState('')
  const [opponentId, setOpponentId]       = useState('')
  const [groundId, setGroundId]           = useState('')
  const [matchDate, setMatchDate]         = useState('')
  const [allTeams, setTeams]              = useState<TeamWithEntries[]>([])
  const teams = ownTeams(session, allTeams)
  const [teamsLoaded, setTeamsLoaded]     = useState(false)
  const [teamId, setTeamId]               = useState('')
  const [conditions, setConditions]       = useState({ overs: '20', players: '11', maxOvers: '', lastManStands: false })
  const [ourTeamSide, setOurTeamSide]     = useState<'home' | 'away'>('home')
  const [freeHit, setFreeHit]             = useState(true)
  const [scoringMode, setScoringMode]     = useState<'club' | 'professional'>('club')
  const [proOn, setProOn]                 = useState(true)
  const scoringOn = moduleOn(useModules(), 'scoring')
  const [newOpponentName, setNewOpponentName] = useState('')
  const [addingOpponent, setAddingOpponent]   = useState(false)

  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      try {
        const db = createBrowserDb()
        const [seasonRows, opponentRows, groundRows, settings, ent, teamRows] = await Promise.all([
          listSeasons(db), listOpponents(db), listGrounds(db), getClubSettings(db), getEntitlements(db).catch(() => null), listTeams(db),
        ])
        setTeams(teamRows.filter(t => t.is_active))
        setTeamsLoaded(true)
        setConditions(c => ({ ...c, players: String(settings.default_xi_size) }))
        const pro = !ent || hasFeature(ent, 'professional_scoring')
        setProOn(pro)
        setSeasons(seasonRows)
        const active = seasonRows.find(x => x.is_active)
        if (active) setSeasonId(active.id)
        setOpponents(opponentRows)
        setOpponentsLoaded(true)
        setGrounds(groundRows)
        if (settings.default_scoring_mode === 'club' || (settings.default_scoring_mode === 'professional' && pro)) {
          setScoringMode(settings.default_scoring_mode)
        }
      } catch (e) { setError(toDbError(e).message) }
    }
    load()
  }, [])

  useEffect(() => {
    if (!seasonId) return
    listCompetitions(createBrowserDb(), { seasonId })
      .then(rows => { setCompetitions(rows.filter(c => c.is_active)); setCompetitionsSeason(seasonId) })
      .catch(e => setError(toDbError(e).message))
  }, [seasonId])

  const activeSeason = seasons.find(x => x.id === seasonId)
  const team = teams.find(t => t.id === teamId)
  const friendly = competitionId === FRIENDLY
  const selectedComp = competitions.find(c => c.id === competitionId)
  const entered = (t: TeamWithEntries, compId: string) => t.entries.some(e => e.competition.id === compId)
  // The team's kind narrows the list; the competitions it already plays in come first.
  const visibleCompetitions = competitions
    .filter(c => !team || c.category === team.category || entered(team, c.id))
    .sort((a, b) => Number(!!team && entered(team, b.id)) - Number(!!team && entered(team, a.id)))

  function handleCompetitionChange(id: string) {
    setCompetitionId(id)
    const comp = competitions.find(c => c.id === id)
    if (comp || id === FRIENDLY) setFreeHit(comp?.free_hit_on_no_ball ?? true) // the competition's playing condition; can still be changed here
    const only = teams.filter(t => entered(t, id))
    if (!teamId && only.length === 1) setTeamId(only[0].id)
  }

  function handleTeamChange(id: string) {
    setTeamId(id)
    const t = teams.find(x => x.id === id)
    if (t && selectedComp && selectedComp.category !== t.category && !entered(t, selectedComp.id)) setCompetitionId('')
  }

  async function addNewOpponent() {
    if (!newOpponentName.trim()) return
    try {
      const data = await createOpponent(createBrowserDb(), { canonical_name: newOpponentName.trim() })
      setOpponents(prev => [...prev, data])
      setOpponentId(data.id)
      setAddingOpponent(false)
      setNewOpponentName('')
    } catch (e) { setError(toDbError(e).message) }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!seasonId || !team || !(selectedComp || friendly) || !opponentId || !matchDate) {
      setError('All required fields must be filled.')
      return
    }

    const overs = Number(conditions.overs), players = Number(conditions.players), maxOvers = conditions.maxOvers === '' ? null : Number(conditions.maxOvers)
    if (friendly && !(Number.isInteger(overs) && overs >= 1 && overs <= 100 && Number.isInteger(players) && players >= 2 && players <= 15
      && (maxOvers === null || (Number.isInteger(maxOvers) && maxOvers >= 1)))) {
      setError('Check the overs and players: 1 to 100 overs, 2 to 15 players a side.')
      return
    }

    setSaving(true)
    setError(null)

    try {
      await createFixture(createBrowserDb(), {
        season_id: seasonId,
        team_id: team.id,
        competition_id: selectedComp?.id ?? null,
        opponent_id: opponentId,
        ground_id: groundId || null,
        match_date: new Date(matchDate).toISOString(),
        our_team_side: ourTeamSide,
        free_hit_on_no_ball: freeHit,
        ...(selectedComp ? {
          match_format: selectedComp.match_format,
          overs_per_innings: selectedComp.overs_per_innings,
          xi_size: selectedComp.xi_size,
          last_man_stands: selectedComp.last_man_stands,
          max_overs_per_bowler: selectedComp.max_overs_per_bowler,
        } : {
          match_format: overs === 20 ? 't20' as const : 'club' as const,
          overs_per_innings: overs,
          xi_size: players,
          last_man_stands: conditions.lastManStands,
          max_overs_per_bowler: maxOvers,
        }),
        scoring_mode: scoringMode,
      })
      router.push('/admin/matches')
    } catch (e) {
      setError(toDbError(e).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <style>{`
        .new-match-page { padding-top: var(--nav-h); min-height: 100vh; padding-bottom: 80px; }
        .form-section { margin-bottom: 28px; }
        .form-label { font-size: 13px; color: var(--muted); margin-bottom: 6px; display: block; }
        .form-select, .form-input {
          width: 100%; padding: 10px 14px;
          background: var(--surface); border: 1px solid var(--border);
          border-radius: 4px; color: var(--text); font-size: 14px;
        }
        .form-select:focus, .form-input:focus { outline: none; border-color: var(--lime); }
      `}</style>

      <div className="new-match-page">
        <div className="page-hero">
          <div className="container">
            <div className="section-label">Admin</div>
            <h1>New Match</h1>
          </div>
        </div>

        <div className="container" style={{ maxWidth: 600, paddingTop: 40 }}>
          <NoTeamYet />
          <form onSubmit={handleSubmit}>
            {/* Season — read-only if active */}
            <div className="form-section">
              <label className="form-label" htmlFor={activeSeason ? undefined : `${uid}-season`}>Season</label>
              {activeSeason ? (
                <div style={{ padding: '10px 14px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, fontSize: 14 }}>
                  {activeSeason.name}
                </div>
              ) : (
                <select id={`${uid}-season`} className="form-select" value={seasonId} onChange={e => setSeasonId(e.target.value)}>
                  <option value="">Select season...</option>
                  {seasons.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              )}
              {!activeSeason && <p style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>No active season found. Create one first.</p>}
            </div>

            {/* Team */}
            <div className="form-section">
              <label className="form-label" htmlFor={`${uid}-team`}>Team *</label>
              <select id={`${uid}-team`} className="form-select" value={teamId} onChange={e => handleTeamChange(e.target.value)} required>
                <option value="">Select team...</option>
                {teams.map(t => <option key={t.id} value={t.id}>{t.name} ({t.age_group ?? t.category})</option>)}
              </select>
              {teamsLoaded && teams.length === 0 && !hasNoTeam(session) && (
                <p data-testid="no-teams" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                  No teams yet. {isAdmin ? <><Link href="/admin/teams">Add one in Teams</Link> first.</> : 'Ask an admin to add one.'}
                </p>
              )}
            </div>

            {/* Competition */}
            <div className="form-section">
              <label className="form-label" htmlFor={`${uid}-1`}>Competition *</label>
              <select id={`${uid}-1`}
                className="form-select"
                value={competitionId}
                onChange={e => handleCompetitionChange(e.target.value)}
                required
              >
                <option value="">Select competition...</option>
                {visibleCompetitions.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.overs_per_innings} ov · {c.category ?? 'senior'})
                  </option>
                ))}
                <option value={FRIENDLY}>Friendly (no competition)</option>
              </select>
              {seasonId && competitionsSeason === seasonId && visibleCompetitions.length === 0 && (
                <p data-testid="no-competitions" style={{ color: 'var(--muted)', fontSize: 12, marginTop: 4 }}>
                  No active {team ? `${team.category} ` : ''}competitions in this season, so this can only be a friendly.{' '}
                  {isAdmin ? <Link href="/admin/competitions">Add a competition</Link> : 'An admin can add a competition.'}
                </p>
              )}
              {selectedComp && (
                <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                  {selectedComp.overs_per_innings} overs · {selectedComp.match_format === 'club' ? w.formatLabel : selectedComp.match_format}
                </p>
              )}
            </div>

            {/* A friendly has no competition to take these from */}
            {friendly && (
              <div className="form-section" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                {([['overs', 'Overs per innings', 1, 100], ['players', 'Players per side', 2, 15], ['maxOvers', 'Max overs per bowler', 1, 100]] as const).map(([key, label, min, max]) => (
                  <div key={key}>
                    <label className="form-label" htmlFor={`${uid}-${key}`}>{label}</label>
                    <input id={`${uid}-${key}`} className="form-input" type="number" inputMode="numeric" min={min} max={max} required={key !== 'maxOvers'}
                      placeholder={key === 'maxOvers' ? 'No limit' : undefined}
                      value={conditions[key]} onChange={e => setConditions(c => ({ ...c, [key]: e.target.value }))} />
                  </div>
                ))}
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, minHeight: 44 }}>
                  <input type="checkbox" checked={conditions.lastManStands} onChange={e => setConditions(c => ({ ...c, lastManStands: e.target.checked }))} />
                  Last man stands
                </label>
              </div>
            )}

            {/* Opponent */}
            <div className="form-section">
              <label className="form-label" htmlFor={`${uid}-opp`}>Opponent *</label>
              {addingOpponent ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id={`${uid}-opp`}
                    className="form-input"
                    placeholder="Opponent name"
                    value={newOpponentName}
                    onChange={e => setNewOpponentName(e.target.value)}
                  />
                  <button type="button" className="btn btn-primary" onClick={addNewOpponent} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>Add</button>
                  <button type="button" className="btn btn-ghost" onClick={() => setAddingOpponent(false)}>Cancel</button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <select id={`${uid}-opp`} className="form-select" value={opponentId} onChange={e => setOpponentId(e.target.value)} required>
                    <option value="">Select opponent...</option>
                    {opponents.map(o => <option key={o.id} value={o.id}>{o.canonical_name}</option>)}
                  </select>
                  {isAdmin && (
                    <button type="button" className="btn btn-ghost" onClick={() => setAddingOpponent(true)} disabled={readOnly} title={readOnly ? READ_ONLY_HINT : undefined} style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                      + New
                    </button>
                  )}
                </div>
              )}
              {opponentsLoaded && opponents.length === 0 && !isAdmin && (
                <p data-testid="no-opponents" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                  No opponents yet. Ask an admin to add one.
                </p>
              )}
            </div>

            {/* Ground */}
            <div className="form-section">
              <label className="form-label" htmlFor={`${uid}-2`}>Ground</label>
              <select id={`${uid}-2`} className="form-select" value={groundId} onChange={e => setGroundId(e.target.value)}>
                <option value="">Select ground (optional)</option>
                {grounds.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>

            {/* Date/Time */}
            <div className="form-section">
              <label className="form-label" htmlFor={`${uid}-3`}>Match Date & Time *</label>
              <input id={`${uid}-3`}
                className="form-input"
                type="datetime-local"
                value={matchDate}
                onChange={e => setMatchDate(e.target.value)}
                required
              />
            </div>

            {/* Home/Away */}
            <div className="form-section">
              <label className="form-label" id={`${uid}-side`}>We are playing</label>
              <div role="group" aria-labelledby={`${uid}-side`} style={{ display: 'flex', gap: 10 }}>
                {(['home', 'away'] as const).map(side => (
                  <button
                    key={side}
                    type="button"
                    className={ourTeamSide === side ? 'btn btn-primary' : 'btn btn-ghost'}
                    aria-pressed={ourTeamSide === side}
                    onClick={() => setOurTeamSide(side)}
                    style={{ flex: 1, justifyContent: 'center', textTransform: 'capitalize' }}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>

            {/* Free hit */}
            <div className="form-section">
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={freeHit}
                  onChange={e => setFreeHit(e.target.checked)}
                />
                Free hit after no-ball
              </label>
              {selectedComp && freeHit !== selectedComp.free_hit_on_no_ball && (
                <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
                  {selectedComp.name} plays {selectedComp.free_hit_on_no_ball ? 'with' : 'without'} free hits; this fixture differs.
                </p>
              )}
            </div>

            {/* Scoring Mode */}
            {scoringOn && (
              <div className="form-section">
                <label className="form-label" id={`${uid}-mode`}>Scoring Mode</label>
                <div role="group" aria-labelledby={`${uid}-mode`} style={{ display: 'flex', gap: 10 }}>
                  {(['club', 'professional'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      className={scoringMode === mode ? 'btn btn-primary' : 'btn btn-ghost'}
                      aria-pressed={scoringMode === mode}
                      onClick={() => setScoringMode(mode)}
                      disabled={mode === 'professional' && !proOn}
                      style={{ flex: 1, justifyContent: 'center', textTransform: 'capitalize' }}
                    >
                      {mode === 'club' ? w.everydayScoring : 'Professional'}
                    </button>
                  ))}
                </div>
                {!proOn && <div style={{ marginTop: 8 }}><FeatureUnavailable feature="professional_scoring" /></div>}
                {scoringMode === 'professional' && (
                  <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
                    After each ball the scorer can optionally record wagon wheel, pitch map, shot type, and bowling type.
                  </p>
                )}
              </div>
            )}

            {error && (
              <div style={{ color: 'var(--red)', marginBottom: 16, fontSize: 14 }}>{error}</div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || !activeSeason || readOnly}
              title={readOnly ? READ_ONLY_HINT : undefined}
              style={{ width: '100%', justifyContent: 'center', padding: 14, fontSize: 16 }}
            >
              {saving ? 'Creating...' : 'Create Match'}
            </button>
          </form>
        </div>
      </div>
    </>
  )
}
