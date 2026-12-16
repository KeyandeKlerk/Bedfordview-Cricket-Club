'use client'
import { useAvailabilityWindows } from './_lib/useAvailabilityWindows'
import { AvailabilityStyles } from './_components/AvailabilityStyles'
import { AvailabilityHero } from './_components/AvailabilityHero'
import { CreateWindowForm } from './_components/CreateWindowForm'
import SafeguardingWarning from '@/components/safeguarding/SafeguardingWarning'
import NoTeamYet from '@/components/NoTeamYet'
import { WindowList } from './_components/WindowList'

export default function AvailabilityWindowsPage() {
  const av = useAvailabilityWindows()

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <AvailabilityStyles />

      {/* ── HERO ── */}
      <AvailabilityHero av={av} />

      <div className="container" style={{ paddingTop: 28 }}>

        {av.error && (
          <div className="av-error">
            <span>&#9888;</span>
            {av.error}
          </div>
        )}

        <NoTeamYet />
        <SafeguardingWarning context="running junior availability" />

        {/* ── CREATE FORM ── */}
        {av.showForm && <CreateWindowForm av={av} />}

        {/* ── WINDOW LIST ── */}
        <WindowList av={av} />
      </div>
    </div>
  )
}
