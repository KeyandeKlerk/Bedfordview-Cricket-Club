'use client'
import { useEffect, useRef, useState, useCallback } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession } from '@/components/layout/SessionProvider'
import { getAgeSettings, listPlayerAgeGroups, type PlayerAgeGroup } from '@/lib/db/age-groups'
import type { AgeBand } from '@/lib/age-groups'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { PAGE_SIZE } from '@/lib/db/paging'
import { hasNoTeam } from '@/lib/coach-teams'
import { archivePlayer, countPendingPlayers, createPlayer, getPlayerPrivate, listEditablePlayerIds, listPlayersAdmin, setPlayerActive, setPlayerDateOfBirth, updatePlayer, type Player } from '@/lib/db/people'
import type { Tab } from './players'

export function usePlayersAdmin() {
  const { readOnly } = useClubStatus()
  const session = useSession()
  const { capabilities } = session
  const limited = session.coachedTeamIds !== null
  // A coach limited to their own teams: who they may change. Null = not read yet.
  const [editable, setEditable] = useState<Set<string> | null>(null)
  const canChange = (p: Player) => !limited || !!editable?.has(p.id)
  const canEditDob = capabilities.includes('admin')
  const [ageGroups, setAgeGroups] = useState<Map<string, PlayerAgeGroup>>(new Map())
  const [bands, setBands] = useState<AgeBand[]>([])
  const [ageFilter, setAgeFilter] = useState('')
  const [dob, setDob] = useState('')
  const [dobLoaded, setDobLoaded] = useState('')
  // The player whose form is open: a slow DOB load for another one is dropped.
  const dobFor = useRef<string | null>(null)
  const ro = { disabled: readOnly, title: readOnly ? READ_ONLY_HINT : undefined }
  const roNew = { ...ro, disabled: readOnly || hasNoTeam(session) }
  const [tab, setTab]               = useState<Tab>('active')
  const [players, setPlayers]       = useState<Player[]>([])
  const [pendingCount, setPendingCount] = useState(0)
  const [loading, setLoading]       = useState(true)
  const [hasMore, setHasMore]       = useState(false)
  const [page, setPage]             = useState(0)
  const [listError, setListError]   = useState<string | null>(null)
  const [actioning, setActioning]   = useState<string | null>(null)

  // Edit / new player modal
  const [editPlayer, setEditPlayer] = useState<Player | null | 'new'>(null)
  const [form, setForm]             = useState<Partial<Player>>({})
  const [saving, setSaving]         = useState(false)
  const [formError, setFormError]   = useState<string | null>(null)

  // Deactivate confirmation
  const [deactivateTarget, setDeactivateTarget] = useState<Player | null>(null)
  const [deactivating, setDeactivating]         = useState(false)

  const [search, setSearch] = useState('')

  const load = useCallback(async (t: Tab, p: number) => {
    setLoading(true); setListError(null)
    try {
      const db = createBrowserDb()
      const rows = await listPlayersAdmin(db, { status: t, page: p })
      setHasMore(rows.length === PAGE_SIZE)
      setPlayers(prev => p === 0 ? rows : [...prev, ...rows.filter(r => !prev.some(x => x.id === r.id))])
    } catch (e) { setListError(toDbError(e).message) }
    setLoading(false)
  }, [])

  const loadPendingCount = useCallback(async () => {
    try { setPendingCount(await countPendingPlayers(createBrowserDb())) } catch { /* badge only */ }
  }, [])

  /* eslint-disable react-hooks/set-state-in-effect -- initial loads; state is set after awaited fetches */
  useEffect(() => { setPage(0); load(tab, 0) }, [tab, load])
  useEffect(() => { loadPendingCount() }, [loadPendingCount])
  useEffect(() => {
    if (limited) listEditablePlayerIds(createBrowserDb()).then(ids => setEditable(new Set(ids))).catch(e => setListError(toDbError(e).message))
  }, [limited])
  useEffect(() => {
    const db = createBrowserDb()
    listPlayerAgeGroups(db).then(setAgeGroups).catch(() => { /* age groups are an extra */ })
    getAgeSettings(db).then(s => setBands(s.bands)).catch(() => { /* idem */ })
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect */

  // ── Player CRUD ────────────────────────────────────────────────────────────

  function openNew() {
    setForm({ first_name: '', last_name: '', batting_style: '', bowling_style: '', is_junior: false })
    setEditPlayer('new')
    setFormError(null)
  }

  function openEdit(player: Player) {
    setForm({ ...player })
    setEditPlayer(player)
    setFormError(null)
    setDob(''); setDobLoaded('')
    dobFor.current = player.id
    if (canEditDob) {
      getPlayerPrivate(createBrowserDb(), player.id).then(pp => { if (dobFor.current !== player.id) return; setDob(pp?.date_of_birth ?? ''); setDobLoaded(pp?.date_of_birth ?? '') }).catch(() => { /* DOB stays blank */ })
    }
  }

  function closeModal() { dobFor.current = null; setEditPlayer(null); setFormError(null) }

  async function handleSave() {
    if (!form.first_name?.trim() || !form.last_name?.trim()) {
      setFormError('First name and last name are required.')
      return
    }
    setSaving(true); setFormError(null)
    const fields = {
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      batting_style: form.batting_style || null,
      bowling_style: form.bowling_style || null,
      is_junior: !!form.is_junior,
    }
    try {
      const db = createBrowserDb()
      if (editPlayer === 'new') {
        const data = await createPlayer(db, { ...fields, is_active: true })
        setEditable(prev => prev && new Set(prev).add(data.id))
        if (tab === 'active') setPlayers(prev => [...prev, data].sort((a, b) => a.last_name.localeCompare(b.last_name)))
      } else if (editPlayer) {
        const data = await updatePlayer(db, (editPlayer as Player).id, fields)
        setPlayers(prev => prev.map(p => p.id === data.id ? data : p))
        if (canEditDob && dob !== dobLoaded) {
          await setPlayerDateOfBirth(db, data.id, dob || null)
          listPlayerAgeGroups(db).then(setAgeGroups).catch(() => { /* keep the old groups */ })
        }
      }
      closeModal()
    } catch (e) {
      setFormError(toDbError(e).message)
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return
    setDeactivating(true)
    try {
      await setPlayerActive(createBrowserDb(), deactivateTarget.id, false)
      setPlayers(prev => prev.filter(p => p.id !== deactivateTarget.id))
      setDeactivateTarget(null)
      loadPendingCount()
    } catch (e) { setListError(toDbError(e).message); setDeactivateTarget(null) }
    setDeactivating(false)
  }

  async function activate(p: Player) {
    setActioning(`activate:${p.id}`); setListError(null)
    try {
      await setPlayerActive(createBrowserDb(), p.id, true)
      setPlayers(prev => prev.filter(x => x.id !== p.id))
      setPendingCount(n => Math.max(0, n - 1))
    } catch (e) { setListError(toDbError(e).message) }
    setActioning(null)
  }

  async function reject(p: Player) {
    setActioning(`reject:${p.id}`); setListError(null)
    try {
      await archivePlayer(createBrowserDb(), p.id)
      setPlayers(prev => prev.filter(x => x.id !== p.id))
      setPendingCount(n => Math.max(0, n - 1))
    } catch (e) { setListError(toDbError(e).message) }
    setActioning(null)
  }

  const visiblePlayers = players.filter(p => {
    const q = search.trim().toLowerCase()
    if (ageFilter === '__none') { if (ageGroups.has(p.id)) return false }
    else if (ageFilter && ageGroups.get(p.id)?.age_group !== ageFilter) return false
    return !q || `${p.first_name} ${p.last_name}`.toLowerCase().includes(q)
  })
  const isNew = editPlayer === 'new'

  // ── Render ─────────────────────────────────────────────────────────────────

  return {
    readOnly, ro, roNew, canChange, tab, setTab, ageGroups, bands, ageFilter, setAgeFilter, dob, setDob, canEditDob, players, setPlayers, pendingCount, setPendingCount, loading, setLoading, hasMore, setHasMore, page, setPage, listError, setListError, actioning, setActioning, editPlayer, setEditPlayer, form, setForm, saving, setSaving, formError, setFormError, deactivateTarget, setDeactivateTarget, deactivating, setDeactivating, search, setSearch, load, loadPendingCount, openNew, openEdit, closeModal, handleSave, confirmDeactivate, activate, reject, visiblePlayers, isNew
  }
}

export type PlayersState = ReturnType<typeof usePlayersAdmin>
