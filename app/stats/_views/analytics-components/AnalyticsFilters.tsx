import type { AnalyticsState } from '../analytics-lib/useAnalytics'
import { Select } from '@/components/ui/Field'

/** Season and competition as selects, the same shape as Leaders and Matches (redesign §5.5). */
export function AnalyticsFilters({ a }: { a: AnalyticsState }) {
  const { selectedSeasonId, setSelectedSeasonId, selectedCompetitionId, setSelectedCompetitionId, seasons, competitions } = a
  return (
    <>
      <Select label="Season" value={selectedSeasonId} onChange={(e) => setSelectedSeasonId(e.target.value)}
        options={[{ value: 'career', label: 'All seasons' }, ...seasons.map((s: { id: string; name: string }) => ({ value: s.id, label: s.name }))]} />
      {competitions.length > 0 && (
        <Select label="Competition" value={selectedCompetitionId} onChange={(e) => setSelectedCompetitionId(e.target.value)}
          options={[{ value: 'all', label: 'All competitions' }, ...competitions.map((c: { id: string; name: string }) => ({ value: c.id, label: c.name }))]} />
      )}
    </>
  )
}
