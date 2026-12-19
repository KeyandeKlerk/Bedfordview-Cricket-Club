'use client'
import { useAnalytics } from './analytics-lib/useAnalytics'
import { AnalyticsStyles } from './analytics-components/AnalyticsStyles'
import PageHeader from '@/components/ui/PageHeader'
import { AnalyticsFilters } from './analytics-components/AnalyticsFilters'
import { ResultsSection } from './analytics-components/ResultsSection'
import { ChasingSection } from './analytics-components/ChasingSection'
import { BattingOrderSection } from './analytics-components/BattingOrderSection'
import { RunRateSection } from './analytics-components/RunRateSection'
import { OpeningSection } from './analytics-components/OpeningSection'
import { AppearancesSection } from './analytics-components/AppearancesSection'
import { HeadToHeadSection } from './analytics-components/HeadToHeadSection'
import { MatchLinksSection } from './analytics-components/MatchLinksSection'

/** The Analysis view of /stats (analytics module). */
export default function AnalyticsContent({ viewSwitch }: { viewSwitch: React.ReactNode }) {
  const a = useAnalytics()
  const { loading, filteredMatches } = a

  return (
    <>
      <AnalyticsStyles />

      <div className="page">
        <div className="container" style={{ paddingBottom: 80 }}>
          <PageHeader title="Stats" description="How the teams are doing: results, chasing, run rates and more." />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 24 }}>
            {viewSwitch}
            <AnalyticsFilters a={a} />
          </div>

          {loading ? (
            <div className="profile-loading">Loading analysis…</div>
          ) : filteredMatches.length === 0 ? (
            <div className="empty-profile">No completed matches found for this period.</div>
          ) : (
            <>
              <ResultsSection a={a} />

              <ChasingSection a={a} />

              <BattingOrderSection a={a} />

              <RunRateSection a={a} />

              <OpeningSection a={a} />

              <AppearancesSection a={a} />

              <HeadToHeadSection a={a} />

              <MatchLinksSection a={a} />
            </>
          )}
        </div>
      </div>
    </>
  )
}
