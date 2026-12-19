'use client'
import FilterBar from '@/components/ui/FilterBar'

export type StatsView = 'leaders' | 'records' | 'analysis'

/** Leaders · Records · Analysis (with analytics), kept in `?view=` (redesign §5.5). Other filters are dropped on a switch. */
export default function StatsViewSwitch({ analysis }: { analysis: boolean }) {
  return (
    <FilterBar view={{ label: 'Show', fallback: 'leaders', options: [
      { value: 'leaders', label: 'Leaders' },
      { value: 'records', label: 'Records' },
      ...(analysis ? [{ value: 'analysis', label: 'Analysis' }] : []),
    ] }} />
  )
}
