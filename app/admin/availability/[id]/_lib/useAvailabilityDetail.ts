'use client'
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { PAGE_SIZE } from '@/lib/db/paging'
import { listSeasons } from '@/lib/db/club'
import { listGuardedPlayerIds, listPlayersAdmin, type Player } from '@/lib/db/people'
import { askedMatches } from '@/lib/availability-asked'
import { listAskedPlayerIds, listSeasonSquads, type SquadRow } from '@/lib/db/squads'
import { getSelection, getWindow, getWindowResponses, listUnlinkedUpcomingMatches, listWindowMatches, setMatchesWindow } from '@/lib/db/availability'
import { coachesTeam, seesRequest } from '@/lib/coach-teams'
import { isOpen } from './format'
import { buildPlayerRows, countStatuses, effectiveResponse, listedPlayers } from './rows'
import type { AvailabilityWindow, AvailabilityResponse, ActivePlayer, Match } from './types'

export function useAvailabilityDetail() {
  const { readOnly } = useClubStatus()
  const ro = { disabled: readOnly, title: readOnly ? READ_ONLY_HINT : undefined }
  const session = useSession()
  const params = useParams()
  const windowId = params.id as string

  const [window_, setWindow] = useState<AvailabilityWindow | null>(null)
  const [responses, setResponses] = useState<AvailabilityResponse[]>([])
  const [squads, setSquads] = useState<SquadRow[]>([])
  const [allPlayers, setAllPlayers] = useState<ActivePlayer[]>([])
  const [matches, setMatches] = useState<Match[]>([])
  const [selections, setSelections] = useState<Record<string, boolean>>({})
  // Which linked match the responses are shown for (null = the first one).
  const [pickedMatchId, setPickedMatchId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Link panel state
  const [showLinkPanel, setShowLinkPanel] = useState(false)
  const [unlinkableMatches, setUnlinkableMatches] = useState<Match[]>([])
  const [linkPanelLoading, setLinkPanelLoading] = useState(false)
  const [linkPanelError, setLinkPanelError] = useState<string | null>(null)
  const [linkingId, setLinkingId] = useState<string | null>(null)
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null)
  const [showAllUnlinked, setShowAllUnlinked] = useState(false)

  useEffect(() => {
    if (!windowId) return
    async function load() {
      try {
        const db = createBrowserDb()
        const win = await getWindow(db, windowId)
        if (!win) { setError('Availability window not found.'); setLoading(false); return }
        const pool: Player[] = []
        for (let page = 0; page < 20; page++) {
          const rows = await listPlayersAdmin(db, { status: 'active', page })
          pool.push(...rows)
          if (rows.length < PAGE_SIZE) break
        }
        const [responseRows, matchRows, seasons, guarded, asked, squadRows] = await Promise.all([
          getWindowResponses(db, windowId), listWindowMatches(db, windowId), listSeasons(db),
          listGuardedPlayerIds(db), win.team_ids ? listAskedPlayerIds(db, windowId) : null, win.team_ids ? listSeasonSquads(db, win.season_id) : [],
        ])
        setWindow({ ...win, season: seasons.find(x => x.id === win.season_id) ?? null })
        setResponses(responseRows as AvailabilityResponse[])
        setSquads(squadRows)
        setAllPlayers(listedPlayers(pool, { asked: asked && new Set(asked), guarded: new Set(guarded), answered: new Set(responseRows.map(r => r.player_id)) }))
        setMatches(matchRows)
        const picks = await Promise.all(matchRows.map(async m => [m.id, (await getSelection(db, m.id)).length > 0] as const))
        setSelections(Object.fromEntries(picks.filter(([, has]) => has)))
      } catch (e) { setError(toDbError(e).message) }
      setLoading(false)
    }
    load()
  }, [windowId])

  async function openLinkPanel() {
    setShowLinkPanel(true)
    setLinkPanelError(null)
    setLinkPanelLoading(true)
    try {
      setUnlinkableMatches((await listUnlinkedUpcomingMatches(createBrowserDb())).filter(m => coachesTeam(session, m.team.id)))
    } catch (e) { setLinkPanelError(toDbError(e).message) }
    setLinkPanelLoading(false)
  }

  async function handleLink(matchId: string) {
    setLinkingId(matchId)
    try {
      await setMatchesWindow(createBrowserDb(), [matchId], windowId)
      const linked = unlinkableMatches.find(m => m.id === matchId)
      if (linked) {
        setMatches(prev => [...prev, linked].sort((a, b) => a.match_date.localeCompare(b.match_date)))
        setUnlinkableMatches(prev => prev.filter(m => m.id !== matchId))
      }
    } catch (e) { setLinkPanelError(toDbError(e).message) }
    setLinkingId(null)
  }

  async function handleUnlink(matchId: string) {
    setUnlinkingId(matchId)
    try {
      await setMatchesWindow(createBrowserDb(), [matchId], null)
      const removed = matches.find(m => m.id === matchId)
      setMatches(prev => prev.filter(m => m.id !== matchId))
      if (removed && showLinkPanel) {
        setUnlinkableMatches(prev => [...prev, removed].sort((a, b) => a.match_date.localeCompare(b.match_date)))
      }
      setSelections(prev => { const n = { ...prev }; delete n[matchId]; return n })
    } catch (e) { setError(toDbError(e).message) }
    setUnlinkingId(null)
  }

  // Responses are per match: show the picked (default first) match's effective answers.
  const shownMatch = matches.find(m => m.id === pickedMatchId) ?? matches[0] ?? null
  const shownMatchId = shownMatch?.id ?? null
  // For one match of a request to several teams: those asked about it, and anyone who answered for it.
  const askedHere = allPlayers.filter(p => !shownMatch || effectiveResponse(responses, p.id, shownMatch.id)
    || askedMatches([shownMatch], window_?.team_ids ?? null, new Set(squads.filter(s => s.player_id === p.id).map(s => s.team_id))).length > 0)
  const { playerRows, sortedRows } = buildPlayerRows(askedHere, responses, shownMatchId)

  // Summary counts
  const counts = countStatuses(playerRows)

  // Another team's request: its answers are closed to this coach, so a list would wrongly say nobody replied.
  const closed = !!window_ && !seesRequest(session, window_.team_ids) && !matches.some(m => coachesTeam(session, m.team.id))
  const open = window_ ? isOpen(window_.deadline) : false

  return {
    closed, readOnly, ro, canChange: (m: Match) => coachesTeam(session, m.team.id), windowId, window_, setWindow, responses, setResponses, allPlayers, setAllPlayers, matches, setMatches, shownMatch, setPickedMatchId, selections, setSelections, loading, setLoading, error, setError, showLinkPanel, setShowLinkPanel, unlinkableMatches, setUnlinkableMatches, linkPanelLoading, setLinkPanelLoading, linkPanelError, setLinkPanelError, linkingId, setLinkingId, unlinkingId, setUnlinkingId, showAllUnlinked, setShowAllUnlinked, openLinkPanel, handleLink, handleUnlink, sortedRows, counts, open
  }
}

export type DetailState = ReturnType<typeof useAvailabilityDetail>
