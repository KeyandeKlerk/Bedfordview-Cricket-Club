'use client'
import { useAnalytics } from './_lib/useAnalytics'
import { AnalyticsStyles } from './_components/AnalyticsStyles'
import { AnalyticsHero } from './_components/AnalyticsHero'
import { AnalyticsFilters } from './_components/AnalyticsFilters'
import { ResultsSection } from './_components/ResultsSection'
import { ChasingSection } from './_components/ChasingSection'
import { BattingOrderSection } from './_components/BattingOrderSection'
import { RunRateSection } from './_components/RunRateSection'
import { OpeningSection } from './_components/OpeningSection'
import { AppearancesSection } from './_components/AppearancesSection'
import { HeadToHeadSection } from './_components/HeadToHeadSection'
import { MatchLinksSection } from './_components/MatchLinksSection'

export default function AnalyticsPage() {
  const a = useAnalytics()
  const { loading, filteredMatches } = a

  return (
    <>
      <AnalyticsStyles />

      <div className="analytics-page">
        {/* Hero */}
        <AnalyticsHero a={a} />

        <div className="container" style={{ paddingBottom: 80 }}>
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
