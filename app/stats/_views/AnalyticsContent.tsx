'use client'
import { useAnalytics } from './analytics-lib/useAnalytics'
import { AnalyticsStyles } from './analytics-components/AnalyticsStyles'
import { AnalyticsHero } from './analytics-components/AnalyticsHero'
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

      <div className="analytics-page">
        {/* Hero */}
        <AnalyticsHero a={a} />

        <div className="container" style={{ paddingBottom: 80 }}>
          {viewSwitch}
          {/* Filters */}
          <AnalyticsFilters a={a} />

          {loading ? (
            <div className="profile-loading">Loading analytics\u2026</div>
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
