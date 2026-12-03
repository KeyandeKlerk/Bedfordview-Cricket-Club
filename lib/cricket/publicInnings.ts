/** Minimal innings shape the public scoreboard needs. */
export interface PublicInningsRef {
  id: string
  innings_number: number
  status: string
  target?: number | null
}

/**
 * Which innings the public scorecard follows when the viewer has not picked a tab: the one in progress, else
 * (during the innings break) the innings just completed rather than the pending, ball-less next one, else the
 * latest. `selectedId` (a tab the viewer chose) always wins.
 */
export function pickActiveInnings<T extends PublicInningsRef>(
  innings: T[],
  selectedId: string | null,
  matchStatus: string | null | undefined,
): T | undefined {
  const picked = selectedId ? innings.find(i => i.id === selectedId) : undefined
  if (picked) return picked
  const live = innings.find(i => i.status === 'in_progress')
  if (live) return live
  if (matchStatus === 'innings_break') {
    const finished = innings.filter(i => i.status === 'completed' || i.status === 'declared')
    if (finished.length > 0) return finished[finished.length - 1]
  }
  return innings[innings.length - 1]
}

/** The chase target to show at the innings break: the pending next innings' target, else runs scored + 1. */
export function inningsBreakTarget<T extends PublicInningsRef>(innings: T[], active: T | undefined, runs: number): number {
  const next = active ? innings.find(i => i.innings_number === active.innings_number + 1) : undefined
  return next?.target ?? runs + 1
}
