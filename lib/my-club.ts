import { askedMatches } from './availability-asked'

/** What a member still has to do, for themselves and the children they answer for (redesign §4.3 "My club"). */

export type AvailabilityTodo = {
  kind: 'availability'
  key: string
  windowId: string
  /** null = the whole request (it has no matches linked). */
  matchId: string | null
  playerId: string
  /** The child's first name when a guardian answers for them; null for the member's own answer. */
  forName: string | null
  /** The request's own title ("Weekend 1"). */
  windowTitle: string
  title: string
  detail: string
  deadline: string
}

export type SelectionTodo = { kind: 'selection'; key: string; matchId: string; playerId: string; forName: string | null; title: string; detail: string }

export type TodoWindow = { id: string; title: string; deadline: string; team_ids: string[] | null }
export type TodoMatch = { id: string; match_date: string; team: { id: string; name: string }; opponent: { canonical_name: string } | null }
export type TodoAnswer = { player_id: string; match_id: string | null; status: string }

const when = (iso: string, timeZone?: string) =>
  new Date(iso).toLocaleString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone })

/**
 * One item per unanswered question: per match the person is asked about (a per-match answer, or a whole-window answer,
 * counts), or per request when it has no matches. `people` maps a player id to the child's name (null = the member).
 */
export function availabilityTodos(args: {
  window: TodoWindow
  matches: TodoMatch[]
  people: Map<string, string | null>
  answers: TodoAnswer[]
  squads: { player_id: string; team_id: string }[]
  timeZone?: string
}): AvailabilityTodo[] {
  const { window: w, matches, people, answers, squads, timeZone } = args
  const out: AvailabilityTodo[] = []
  for (const [playerId, forName] of people) {
    const mine = answers.filter((a) => a.player_id === playerId)
    const whole = mine.find((a) => a.match_id == null)?.status
    const asked = askedMatches(matches, w.team_ids, new Set(squads.filter((r) => r.player_id === playerId).map((r) => r.team_id)))
    if (!asked.length) {
      if (!whole) out.push({ kind: 'availability', key: `${w.id}:${playerId}:all`, windowId: w.id, matchId: null, playerId, forName, windowTitle: w.title, title: w.title, detail: `Answer by ${when(w.deadline, timeZone)}`, deadline: w.deadline })
      continue
    }
    for (const m of asked) {
      if (mine.some((a) => a.match_id === m.id) || whole) continue
      out.push({
        kind: 'availability', key: `${w.id}:${playerId}:${m.id}`, windowId: w.id, matchId: m.id, playerId, forName, windowTitle: w.title,
        title: `${m.team.name} vs ${m.opponent?.canonical_name ?? 'TBC'}`,
        detail: when(m.match_date, timeZone), deadline: w.deadline,
      })
    }
  }
  return out
}

export type MySelection = { match_id: string; player_id: string; announced_at: string | null; confirmed_at: string | null; withdrawn_at: string | null }
export type SelectionState = 'not_announced' | 'selected' | 'not_selected'

/** Announced, still in the team, not yet confirmed, and the match is still to come. */
export function selectionTodos(rows: MySelection[], matches: Map<string, TodoMatch>, people: Map<string, string | null>, timeZone?: string): SelectionTodo[] {
  return rows
    .filter((r) => r.announced_at && !r.withdrawn_at && !r.confirmed_at && matches.has(r.match_id) && people.has(r.player_id))
    .map((r) => {
      const m = matches.get(r.match_id)!
      return {
        kind: 'selection' as const, key: `sel:${r.match_id}:${r.player_id}`, matchId: r.match_id, playerId: r.player_id, forName: people.get(r.player_id) ?? null,
        title: `Selected: ${m.team.name} vs ${m.opponent?.canonical_name ?? 'TBC'}`, detail: when(m.match_date, timeZone),
      }
    })
}

/** For one match: has the team been announced, and is this player in it. */
export function selectionState(announcedCount: number, mine: MySelection | undefined): SelectionState {
  if (mine?.announced_at && !mine.withdrawn_at) return 'selected'
  return announcedCount > 0 ? 'not_selected' : 'not_announced'
}

export const SELECTION_LABEL: Record<SelectionState, string> = { not_announced: 'Not announced', selected: 'Selected', not_selected: 'Not selected' }
