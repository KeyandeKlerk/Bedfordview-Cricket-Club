import { loadDashboard } from './_lib/loadDashboard'
import { DashboardStyles } from './_components/DashboardStyles'
import { WelcomeRow } from './_components/WelcomeRow'
import { StatsStrip } from './_components/StatsStrip'
import { LeftColumn } from './_components/LeftColumn'
import { RightColumn } from './_components/RightColumn'
import { RolePanels } from './_components/RolePanels'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const d = await loadDashboard()

  return (
    <>
      <DashboardStyles />

      <div className="db">

        {/* ── 1. WELCOME ROW ── */}
        <WelcomeRow d={d} />

        {/* ── 2. STATS STRIP ── */}
        <StatsStrip d={d} />

        {/* ── 3. TWO-COLUMN GRID ── */}
        <main className="db-main-area container">
          <div className="db-grid">

            {/* LEFT COLUMN */}
            <LeftColumn d={d} />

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
