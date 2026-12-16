'use client'
import { ageLimit } from '@/lib/cricket/match-label'
import { useEffect, useState, useCallback } from 'react'
import { useParams } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useModules } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { PAGE_SIZE } from '@/lib/db/paging'
import { getMatch } from '@/lib/db/cricket'
import { getClubSettings } from '@/lib/db/club'
import { listPlayersAdmin } from '@/lib/db/people'
import {
  announceSelection as announceSelectionRpc, getSelection, getMatchAvailability, membershipStatus,
  saveSelection as saveSelectionRpc,
} from '@/lib/db/availability'
import { getAgeSettings, listPlayerAgeGroups } from '@/lib/db/age-groups'
import { isOverAge, type AgeBand } from '@/lib/age-groups'
import { buildPicks, eligibleForCategory, missingOverrides } from '@/lib/selection'
import type { Match, Player } from './types'
import { AVAIL_ORDER } from './types'

export function useSelectXI() {
  const params = useParams()
  const matchId = params.id as string
  const { readOnly } = useClubStatus()
  const membershipsOn = moduleOn(useModules(), 'memberships')
  const roTitle = readOnly ? READ_ONLY_HINT : undefined

  const [match, setMatch] = useState<Match | null>(null)
  const [players, setPlayers] = useState<Player[]>([])
  const [membershipRule, setMembershipRule] = useState(false)
  // Without the memberships module nobody can buy one, so the club's rule does nothing (save_selection agrees).
  const requireMembership = membershipRule && membershipsOn
  const [bands, setBands] = useState<AgeBand[]>([])
  const [ageFilter, setAgeFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [announcing, setAnnouncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // Override modal (unavailable players)
  const [overrideTarget, setOverrideTarget] = useState<Player | null>(null)
  const [overrideReason, setOverrideReason] = useState('')
  const [overrideError, setOverrideError] = useState('')

  // ── Load data ──────────────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const db = createBrowserDb()
        const m = await getMatch(db, matchId)
        setMatch(m)

        const [settings, selection, avail, ageSettings, ageMap] = await Promise.all([
          getClubSettings(db),
          getSelection(db, matchId),
          // This match's answer: their per-match response, else their whole-window one.
          getMatchAvailability(db, matchId),
          getAgeSettings(db),
          listPlayerAgeGroups(db),
        ])
        setBands(ageSettings.bands)
        setMembershipRule(settings.require_membership_for_selection)

        // Player pool: active players of the competition's category (the RPC rejects the rest).
        const pool = []
        for (let page = 0; page < 20; page++) {
          const rows = await listPlayersAdmin(db, { status: 'active', page })
          pool.push(...rows)
          if (rows.length < PAGE_SIZE) break
        }
        const eligible = pool.filter(pl => eligibleForCategory(pl, m.team.category))
        const memberships = await membershipStatus(db, eligible.map(pl => pl.id))

        const availMap = new Map(avail.map(a => [a.player_id, a]))
        const memberMap = new Map(memberships.map(ms => [ms.player_id, !!ms.is_member]))
        const selMap = new Map(selection.map(sel => [sel.player_id, sel]))

        const merged: Player[] = eligible.map(pl => {
          const a = availMap.get(pl.id)
          const sel = selMap.get(pl.id)
          // A withdrawn player has a selections row (status='withdrawn') but is not currently selected.
          const isSelected = sel?.status === 'selected' || sel?.status === 'confirmed'
          return {
            id: pl.id,
            first_name: pl.first_name,
            last_name: pl.last_name,
            batting_style: pl.batting_style,
            bowling_style: pl.bowling_style,
            is_junior: pl.is_junior,
            age_group: ageMap.get(pl.id)?.age_group ?? null,
            age_rank: ageMap.get(pl.id)?.age_group_rank ?? null,
            over_age: isOverAge(ageMap.get(pl.id)?.age_group_rank, ageLimit(m), ageSettings.bands),
            avail_status: (a?.status as Player['avail_status']) ?? 'no_response',
            avail_note: a?.note ?? null,
            is_member: memberMap.get(pl.id) ?? false,
            selected: isSelected,
            announced: isSelected && !!sel?.announced_at,
            withdrawn: sel?.status === 'withdrawn',
            position: isSelected ? (sel?.position ?? null) : null,
            override_reason: isSelected ? (sel?.override_reason ?? null) : null,
          }
        })

        // Sort: selected (by position) first, then by availability, then name
        merged.sort((a, b) => {
          if (a.selected !== b.selected) return a.selected ? -1 : 1
          const ao = AVAIL_ORDER[a.avail_status] ?? 2
          const bo = AVAIL_ORDER[b.avail_status] ?? 2
          if (ao !== bo) return ao - bo
          return a.last_name.localeCompare(b.last_name)
        })

        setPlayers(merged)
      } catch (e) { setError(toDbError(e).message) }
      setLoading(false)
    }
    load()
  }, [matchId])

  // ── Selection logic ────────────────────────────────────────────────────

  const selectedPlayers = players.filter(p => p.selected).sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
  const selectedCount = selectedPlayers.length
  const xiSize = match?.xi_size ?? 11
  const missing = missingOverrides(requireMembership, players)

  function togglePlayer(player: Player) {
    if (player.avail_status === 'unavailable' && !player.selected) {
      setOverrideTarget(player)
      setOverrideReason('')
      setOverrideError('')
      return
    }
    selectPlayer(player)
  }

  function selectPlayer(player: Player, overrideReasonText?: string) {
    setPlayers(prev => {
      const isSelected = player.selected
      if (isSelected) {
        // Deselect — remove position, re-number remaining
        const updated = prev.map(p =>
          p.id === player.id
            ? { ...p, selected: false, position: null, override_reason: null }
            : p
        )
        const selectedSorted = updated
          .filter(p => p.selected)
          .sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
          .map((p, i) => ({ ...p, position: i + 1 }))
        const selIds = new Set(selectedSorted.map(p => p.id))
        return updated.map(p => (selIds.has(p.id) ? selectedSorted.find(s => s.id === p.id)! : p))
      } else {
        if (selectedCount >= xiSize) return prev // can't exceed the XI size
        const nextPos = selectedCount + 1
        return prev.map(p =>
          p.id === player.id
            ? { ...p, selected: true, position: nextPos, override_reason: overrideReasonText ?? null }
            : p
        )
      }
    })
  }

  function confirmOverride() {
    if (!overrideReason.trim()) {
      setOverrideError('Please provide a reason for the override.')
      return
    }
    if (!overrideTarget) return
    selectPlayer(overrideTarget, overrideReason.trim())
    setOverrideTarget(null)
    setOverrideReason('')
  }

  // ── Reorder ────────────────────────────────────────────────────────────

  function movePosition(playerId: string, dir: -1 | 1) {
    setPlayers(prev => {
      const sorted = prev
        .filter(p => p.selected)
        .sort((a, b) => (a.position ?? 99) - (b.position ?? 99))

      const idx = sorted.findIndex(p => p.id === playerId)
      const swapIdx = idx + dir
      if (swapIdx < 0 || swapIdx >= sorted.length) return prev

      const newSorted = [...sorted]
      ;[newSorted[idx], newSorted[swapIdx]] = [newSorted[swapIdx], newSorted[idx]]
      const renumbered = newSorted.map((p, i) => ({ ...p, position: i + 1 }))

      const selIds = new Set(renumbered.map(p => p.id))
      return prev.map(p => (selIds.has(p.id) ? renumbered.find(s => s.id === p.id)! : p))
    })
  }

  function showToast(msg: string) {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(null), 3000)
  }

  // ── Save selection ─────────────────────────────────────────────────────

  function setPickReason(playerId: string, reason: string) {
    setPlayers(prev => prev.map(p => (p.id === playerId ? { ...p, override_reason: reason } : p)))
  }

  const saveSelection = useCallback(async (): Promise<boolean> => {
    if (saving) return false
    if (missing.length > 0) {
      setError('Add an override reason for each player without an active membership.')
      return false
    }
    setSaving(true)
    setError(null)
    let ok = false
    try {
      await saveSelectionRpc(createBrowserDb(), matchId, buildPicks(players))
      ok = true
    } catch (e) {
      setError(toDbError(e).message)
    }
    setSaving(false)
    if (ok) showToast('Selection saved')
    return ok
  }, [players, matchId, saving, missing.length])

  // ── Announce ───────────────────────────────────────────────────────────

  async function announceSelection() {
    setAnnouncing(true)
    setError(null)
    if (await saveSelection()) {
      try {
        const n = await announceSelectionRpc(createBrowserDb(), matchId)
        setPlayers(prev => prev.map(p => (p.selected ? { ...p, announced: true } : p)))
        showToast(n > 0 ? 'Selection announced!' : 'Already announced')
      } catch (e) {
        setError(`${toDbError(e).message} The selection was saved; try announcing again.`)
      }
    }
    setAnnouncing(false)
  }

  // ── Render ─────────────────────────────────────────────────────────────

  const category = match?.team.category?.toUpperCase() ?? null
  const backHref = match?.availability_window_id
    ? `/admin/availability/${match.availability_window_id}`
    : '/admin/matches'

  return {
    ageFilter, setAgeFilter, bands, matchId, readOnly, roTitle, match, setMatch, players, setPlayers, requireMembership, membershipsOn, loading, setLoading, saving, setSaving, announcing, setAnnouncing, error, setError, toastMsg, setToastMsg, overrideTarget, setOverrideTarget, overrideReason, setOverrideReason, overrideError, setOverrideError, selectedPlayers, selectedCount, xiSize, missing, togglePlayer, selectPlayer, confirmOverride, movePosition, showToast, setPickReason, saveSelection, announceSelection, category, backHref
  }
}

export type SelectState = ReturnType<typeof useSelectXI>
