'use client'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { listSeasons, listTeams, type Season, type TeamWithEntries } from '@/lib/db/club'
import { listSeasonSquads, type SquadRow } from '@/lib/db/squads'
import { createWindow, listUnlinkedUpcomingMatches, listWindows, setMatchesWindow } from '@/lib/db/availability'
import { coachesTeam, hasNoTeam, ownTeams, seesRequest } from '@/lib/coach-teams'
import { EMPTY_FORM } from './types'
import type { AvailabilityWindow, Match } from './types'

export function useAvailabilityWindows() {
  const { readOnly } = useClubStatus()
  const session = useSession()
  const limited = session.coachedTeamIds !== null
  const ro = { disabled: readOnly || hasNoTeam(session), title: readOnly ? READ_ONLY_HINT : undefined }
  const [allWindows, setWindows] = useState<AvailabilityWindow[]>([])
  const [seasons, setSeasons] = useState<Season[]>([])
  const [teams, setTeams] = useState<TeamWithEntries[]>([])
  const [squads, setSquads] = useState<{ season: string; rows: SquadRow[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  // A coach limited to their own teams cannot ask everyone; with one active team there is nothing to choose.
  const defaultTeams = (rows: TeamWithEntries[]) => {
    const own = ownTeams(session, rows).filter(t => t.is_active)
    return !limited ? null : own.length === 1 ? [own[0].id] : []
  }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [formMatches, setFormMatches] = useState<Match[]>([])
  const [formMatchesLoading, setFormMatchesLoading] = useState(false)
  const [formSelectedMatchIds, setFormSelectedMatchIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    async function load() {
      try {
        const db = createBrowserDb()
        const [windowRows, seasonRows, teamRows] = await Promise.all([listWindows(db), listSeasons(db), listTeams(db)])
        setTeams(teamRows)
        setForm(f => ({ ...f, team_ids: defaultTeams(teamRows) }))
        setSeasons(seasonRows)
        setWindows(windowRows.map(w => ({ ...w, season: seasonRows.find(x => x.id === w.season_id) ?? null })))
        // Pre-select active season in the form
        const active = seasonRows.find(x => x.is_active)
        if (active) setForm(f => ({ ...f, season_id: active.id }))
      } catch (e) { setError(toDbError(e).message) }
      setLoading(false)
    }
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- loads once

  // Who each team would ask, for the season chosen in the form.
  const formSeason = showForm ? form.season_id : ''
  useEffect(() => {
    if (!formSeason) return
    let stale = false
    listSeasonSquads(createBrowserDb(), formSeason)
      .then(rows => { if (!stale) setSquads({ season: formSeason, rows }) })
      .catch(e => { if (!stale) setFormError(toDbError(e).message) })
    return () => { stale = true }
  }, [formSeason])

  async function loadFormMatches() {
    setFormMatchesLoading(true)
    try {
      setFormMatches((await listUnlinkedUpcomingMatches(createBrowserDb())).filter(m => coachesTeam(session, m.team.id)))
    } catch (e) { setFormError(toDbError(e).message) }
    setFormMatchesLoading(false)
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (!form.title.trim() || !form.season_id || !form.starts_on || !form.ends_on || !form.deadline) {
      setFormError('All fields are required.')
      return
    }
    if (new Date(form.ends_on) < new Date(form.starts_on)) {
      setFormError('End date must be on or after start date.')
      return
    }
    if (new Date(form.deadline) > new Date(form.ends_on + 'T23:59:59')) {
      setFormError('Deadline must be before the end of the window.')
      return
    }
    if (new Date(form.deadline) <= new Date()) {
      setFormError('Deadline must be in the future.')
      return
    }
    if (form.team_ids?.length === 0) {
      setFormError(limited ? 'Choose at least one team.' : 'Choose at least one team, or ask everyone.')
      return
    }
    setSaving(true)
    try {
      const db = createBrowserDb()
      const created = await createWindow(db, {
        title: form.title.trim(),
        season_id: form.season_id,
        starts_on: form.starts_on,
        ends_on: form.ends_on,
        deadline: new Date(form.deadline).toISOString(),
        team_ids: form.team_ids,
      })
      setWindows(prev => [{ ...created, season: seasons.find(x => x.id === created.season_id) ?? null }, ...prev])
      setForm(f => ({ ...EMPTY_FORM, season_id: f.season_id, team_ids: defaultTeams(teams) }))
      setShowForm(false)
      if (formSelectedMatchIds.size > 0) {
        try { await setMatchesWindow(db, [...formSelectedMatchIds], created.id) }
        catch (le) { setError(`Window created, but linking matches failed: ${toDbError(le).message}`) }
      }
      setFormSelectedMatchIds(new Set())
    } catch (err) {
      setFormError(toDbError(err).message)
    }
    setSaving(false)
  }

  const now = new Date()
  const windows = allWindows.filter(w => seesRequest(session, w.team_ids))
  const activeWindows = windows.filter(w => new Date(w.deadline) > now)
  const pastWindows   = windows.filter(w => new Date(w.deadline) <= now)
  return {
    readOnly, ro, limited, windows, setWindows, teams, ownTeams: ownTeams(session, teams), squads: squads?.season === form.season_id ? squads.rows : null, seasons, setSeasons, loading, setLoading, showForm, setShowForm, form, setForm, saving, setSaving, error, setError, formError, setFormError, formMatches, setFormMatches, formMatchesLoading, setFormMatchesLoading, formSelectedMatchIds, setFormSelectedMatchIds, loadFormMatches, handleCreate, now, activeWindows, pastWindows
  }
}

export type AvailabilityState = ReturnType<typeof useAvailabilityWindows>
