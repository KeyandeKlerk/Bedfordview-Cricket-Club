import { moduleOn } from '@/lib/modules'
import { loadDashboard } from './_lib/loadDashboard'
import { DashboardStyles } from './_components/DashboardStyles'
import GuardianInvites from '@/components/dashboard/GuardianInvites'
import { WelcomeRow } from './_components/WelcomeRow'
import { StatsStrip } from './_components/StatsStrip'
import { LeftColumn } from './_components/LeftColumn'
import { RightColumn } from './_components/RightColumn'
import { RolePanels } from './_components/RolePanels'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const d = await loadDashboard()
  // Without matches there may be nothing for the left column; the profile then takes the full width.
  const leftEmpty = !moduleOn(d.enabled, 'matches') && d.cardState === 'none' && d.windows.length === 0 && !(d.liveMatch && d.isScorerRole)

  return (
    <>
      <DashboardStyles />

      <div className="db">

        {/* ── 1. WELCOME ROW ── */}
        <WelcomeRow d={d} />

        {moduleOn(d.enabled, 'juniors') && <div className="container"><GuardianInvites /></div>}

        {/* ── 2. STATS STRIP ── */}
        <StatsStrip d={d} />

        {/* ── 3. TWO-COLUMN GRID ── */}
        <main className="db-main-area container">
          <div className="db-grid" style={leftEmpty ? { gridTemplateColumns: '1fr' } : undefined}>

            {/* LEFT COLUMN */}
            {!leftEmpty && <LeftColumn d={d} />}

            {/* RIGHT COLUMN */}
            <RightColumn d={d} />

          </div>
        </main>

        {/* ── 4. ROLE PANELS ── */}
        <RolePanels d={d} />

      </div>
    </>
  )
}
