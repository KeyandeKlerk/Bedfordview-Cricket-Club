/** "Updated a few seconds ago" for a live page, from when its data was last fetched. */
export function updatedAgo(fetchedAt: Date, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - fetchedAt.getTime()) / 1000))
  if (seconds < 45) return 'Updated a few seconds ago'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `Updated ${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.round(minutes / 60)
  return `Updated ${hours} hour${hours === 1 ? '' : 's'} ago`
}
