import type { ActivePlayer } from './types'

export function formatDateRange(start: string, end: string): string {
  const s = new Date(start)
  const e = new Date(end)
  const sDay = s.toLocaleDateString('en-ZA', { day: 'numeric' })
  const eDay = e.toLocaleDateString('en-ZA', { day: 'numeric' })
  const sMon = s.toLocaleDateString('en-ZA', { month: 'short' })
  const eMon = e.toLocaleDateString('en-ZA', { month: 'short' })
  if (sMon === eMon) return `${sDay}–${eDay} ${sMon}`
  return `${sDay} ${sMon} – ${eDay} ${eMon}`
}

export function formatDeadline(dt: string): string {
  return new Date(dt).toLocaleDateString('en-ZA', {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

export function formatMatchDate(d: string): string {
  return new Date(d).toLocaleDateString('en-ZA', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  })
}

export function formatSubmitted(dt: string): string {
  return new Date(dt).toLocaleDateString('en-ZA', {
    day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

export function getInitials(p: ActivePlayer) {
  return ((p.first_name[0] ?? '') + (p.last_name[0] ?? '')).toUpperCase()
}

export function isOpen(deadline: string): boolean {
  return new Date(deadline) > new Date()
}
