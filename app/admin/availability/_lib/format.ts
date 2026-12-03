export function toDatetimeLocal(iso: string): string {
  const d = new Date(iso)
  const offset = d.getTimezoneOffset()
  const local = new Date(d.getTime() - offset * 60000)
  return local.toISOString().slice(0, 16)
}
export function formatMatchDate(d: string): string {
  return new Date(d).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })
}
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
  const d = new Date(dt)
  return d.toLocaleDateString('en-ZA', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function isOpen(deadline: string): boolean {
  return new Date(deadline) > new Date()
}
