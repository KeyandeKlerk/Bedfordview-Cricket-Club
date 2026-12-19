'use client'
import FilterBar from '@/components/ui/FilterBar'

/** Records' one filter, Age, in the same select shape as Leaders and Matches (redesign §5.5). */
export default function RecordsFilters() {
  return <FilterBar selects={[{ param: 'category', label: 'Age', options: [{ value: '', label: 'All ages' }, { value: 'senior', label: 'Senior' }, { value: 'junior', label: 'Junior' }] }]} />
}
