import { describe, it, expect } from 'vitest'
import { anonDb, signInAs } from './helpers'
import { isDbError } from '@/lib/db/errors'
import { listSeasons } from '@/lib/db/club'
import { listSquad } from '@/lib/db/people'
import { createFixture, deleteFixture } from '@/lib/db/cricket'
import { listCompetitions, listGrounds, listOpponents } from '@/lib/db/club'
import type { Db } from '@/lib/db/types'
import {
  listWindows, createWindow, updateWindow, getWindowResponses, getMyAvailability, submitAvailability, submitMatchAvailability, getMatchAvailability, setMatchesWindow,
  getSelection, saveSelection, announceSelection, confirmSelection, withdrawSelection, reliability, membershipStatus,
} from '@/lib/db/availability'
import { listMyDependants } from '@/lib/db/people'

/** A fresh upcoming fixture on the seeded competition, so selection tests never share state across runs. */
async function withFreshFixture(coach: Db, fn: (matchId: string) => Promise<void>) {
  const db = anonDb()
  const competition = (await listCompetitions(db)).find((c) => c.name === 'Dev League')!
  const [opponent] = await listOpponents(db)
  const [ground] = await listGrounds(db)
  const m = await createFixture(coach, {
    season_id: competition.season_id, competition_id: competition.id, opponent_id: opponent.id, ground_id: ground.id,
    match_date: new Date(Date.now() + 30 * 86400_000).toISOString(), match_format: competition.match_format,
    scoring_mode: 'club', overs_per_innings: 20, xi_size: 11, last_man_stands: false,
  })
  try { await fn(m.id) } finally { await deleteFixture(await signInAs('admin'), m.id) }
}

async function seededWindowId() {
  const w = (await listWindows(await signInAs('coach'))).find((x) => x.title === 'Next fixture availability')
  if (!w) throw new Error('seeded window missing')
  return w.id
}

describe('availability', () => {
  it('player_submits_availability', async () => {
    const player = await signInAs('player')
    const wid = await seededWindowId()
    const [mine] = (await listSquad(player)).filter((p) => p.display_name?.startsWith('Pat'))
    await submitAvailability(player, wid, mine.id!, 'available', 'keen')
    let rows = await getMyAvailability(player, wid)
    expect(rows.find((r) => r.player_id === mine.id)).toMatchObject({ status: 'available', note: 'keen' })
    await submitAvailability(player, wid, mine.id!, 'tentative')
    rows = await getMyAvailability(player, wid)
    expect(rows.find((r) => r.player_id === mine.id)?.status).toBe('tentative')
    const coach = await signInAs('coach')
    expect((await getWindowResponses(coach, wid)).find((r) => r.player_id === mine.id)).toBeTruthy()
    expect((await reliability(coach)).find((r) => r.player_id === mine.id)).toBeTruthy()
  })

  it('guardian_submits_for_dependant', async () => {
    const g = await signInAs('guardian')
    const wid = await seededWindowId()
    const [kid] = await listMyDependants(g)
    await submitAvailability(g, wid, kid.id, 'unavailable', 'exams')
    expect((await getMyAvailability(g, wid)).find((r) => r.player_id === kid.id)?.status).toBe('unavailable')
    const player = await signInAs('player')
    await expect(submitAvailability(player, wid, kid.id, 'available')).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
  })

  it('per_match_answers_and_effective_availability', async () => {
    const coach = await signInAs('coach')
    const [season] = await listSeasons(anonDb())
    const w = await createWindow(coach, {
      season_id: season.id, title: `T5 per-match ${Date.now()}`, starts_on: '2027-02-06', ends_on: '2027-02-07',
      deadline: new Date(Date.now() + 86400_000).toISOString(),
    })
    await withFreshFixture(coach, async (m1) => {
      await withFreshFixture(coach, async (m2) => {
        await setMatchesWindow(coach, [m1, m2], w.id)
        const player = await signInAs('player')
        const [mine] = (await listSquad(player)).filter((p) => p.display_name?.startsWith('Pat'))
        await submitMatchAvailability(player, w.id, mine.id!, m1, 'available')
        await submitMatchAvailability(player, w.id, mine.id!, m2, 'unavailable', 'away')
        expect((await getMatchAvailability(coach, m1)).find((r) => r.player_id === mine.id)).toMatchObject({ status: 'available', whole_window: false })
        expect((await getMatchAvailability(coach, m2)).find((r) => r.player_id === mine.id)).toMatchObject({ status: 'unavailable', note: 'away' })
        // a whole-window answer covers both matches and replaces the per-match answers
        await submitAvailability(player, w.id, mine.id!, 'tentative')
        for (const m of [m1, m2]) expect((await getMatchAvailability(coach, m)).find((r) => r.player_id === mine.id)).toMatchObject({ status: 'tentative', whole_window: true })
        // another player may not answer for them; a match outside the window is rejected
        const other = await signInAs('guardian')
        await expect(submitMatchAvailability(other, w.id, mine.id!, m1, 'available')).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
        await expect(submitMatchAvailability(player, w.id, mine.id!, crypto.randomUUID(), 'available')).rejects.toSatisfy((e) => isDbError(e, 'NOT_FOUND'))
        await setMatchesWindow(coach, [m1, m2], null)
      })
    })
  })

  it('window_crud_and_deadline', async () => {
    const coach = await signInAs('coach')
    const [season] = await listSeasons(anonDb())
    const w = await createWindow(coach, {
      season_id: season.id, title: `T5 ${Date.now()}`, starts_on: '2027-01-01', ends_on: '2027-01-03',
      deadline: new Date(Date.now() + 86400_000).toISOString(),
    })
    const up = await updateWindow(coach, w.id, { title: 'T5 renamed', deadline: new Date(Date.now() - 1000).toISOString() })
    expect(up.title).toBe('T5 renamed')
    const player = await signInAs('player')
    const [mine] = (await listSquad(player)).filter((p) => p.display_name?.startsWith('Pat'))
    await expect(submitAvailability(player, w.id, mine.id!, 'available')).rejects.toSatisfy((e) => isDbError(e, 'DEADLINE_PASSED'))
    await expect(updateWindow(player, w.id, { title: 'x' })).rejects.toSatisfy((e) => isDbError(e))
  })

  it('coach_saves_and_announces', async () => {
    const coach = await signInAs('coach')
    await withFreshFixture(coach, async (matchId) => {
    const match = { id: matchId }
    const squad = (await listSquad(coach)).filter((p) => !p.is_junior)
    const picks = squad.slice(0, 3).map((p, i) => ({ player_id: p.id!, position: i + 1, override_reason: 'test' }))
    expect(await saveSelection(coach, match.id, picks)).toBe(3)
    // not yet announced: coach sees it, anon does not
    expect((await getSelection(coach, match.id)).length).toBe(3)
    expect(await getSelection(anonDb(), match.id)).toEqual([])
    expect(await announceSelection(coach, match.id)).toBe(3)
    const pub = await getSelection(anonDb(), match.id)
    expect(pub.map((s) => s.player_id).sort()).toEqual(picks.map((p) => p.player_id).sort())
    expect(pub[0]).not.toHaveProperty('override_reason')
    expect(await announceSelection(coach, match.id)).toBe(0)
    const player = await signInAs('player')
    await expect(saveSelection(player, match.id, picks)).rejects.toSatisfy((e) => isDbError(e, 'FORBIDDEN'))
    })
  })

  it('player_confirms_selection', async () => {
    const coach = await signInAs('coach')
    await withFreshFixture(coach, async (matchId) => {
    const match = { id: matchId }
    const player = await signInAs('player')
    const [mine] = (await listSquad(player)).filter((p) => p.display_name?.startsWith('Pat'))
    await saveSelection(coach, match.id, [{ player_id: mine.id!, position: 1, override_reason: 'test' }])
    await announceSelection(coach, match.id)
    await confirmSelection(player, match.id, mine.id!)
    expect((await getSelection(player, match.id)).find((s) => s.player_id === mine.id)?.status).toBe('confirmed')
    await withdrawSelection(player, match.id, mine.id!, 'injured')
    const own = (await getSelection(player, match.id)).find((s) => s.player_id === mine.id)
    expect(own).toMatchObject({ status: 'withdrawn', withdrawn_reason: 'injured' })
    await expect(confirmSelection(player, match.id, mine.id!)).rejects.toSatisfy((e) => isDbError(e, 'INVALID_TRANSITION'))
    })
  })

  it('membership_status_visible_to_coach', async () => {
    const coach = await signInAs('coach')
    const squad = await listSquad(coach)
    const rows = await membershipStatus(coach, squad.slice(0, 2).map((p) => p.id!))
    expect(rows.length).toBe(2)
    expect(await membershipStatus(coach, [])).toEqual([])
  })

  it('reliability_and_membership_hidden_from_non_owners', async () => {
    const player = await signInAs('player')
    const other = await signInAs('guardian')
    const [mine] = (await listSquad(player)).filter((p) => p.display_name?.startsWith('Pat'))
    // A player sees only their own reliability rows; an unrelated signed-in user sees none of them.
    expect((await reliability(player)).every((r) => r.player_id === mine.id)).toBe(true)
    expect((await reliability(other)).some((r) => r.player_id === mine.id)).toBe(false)
    // Membership status: self sees own row, unrelated users see nothing for it, coach sees it.
    expect((await membershipStatus(player, [mine.id!])).map((r) => r.player_id)).toEqual([mine.id])
    expect(await membershipStatus(other, [mine.id!])).toEqual([])
    expect((await membershipStatus(await signInAs('coach'), [mine.id!])).length).toBe(1)
  })
})
