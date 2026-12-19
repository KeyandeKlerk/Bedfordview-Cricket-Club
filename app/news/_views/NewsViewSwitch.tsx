'use client'
import FilterBar from '@/components/ui/FilterBar'

/** Stories · Photos, kept in `?view=` (redesign §5.6; Photos was /gallery). */
export default function NewsViewSwitch() {
  return <FilterBar view={{ label: 'Show', fallback: 'stories', options: [{ value: 'stories', label: 'Stories' }, { value: 'photos', label: 'Photos' }] }} />
}
