'use client'
import Link from 'next/link'
import { useAvailabilityDetail } from './_lib/useAvailabilityDetail'
import { DetailStyles } from './_components/DetailStyles'
import { DetailHero } from './_components/DetailHero'
import { SummaryBar } from './_components/SummaryBar'
import { PlayerResponses } from './_components/PlayerResponses'
import { LinkPanel } from './_components/LinkPanel'
import { MatchList } from './_components/MatchList'

export default function AvailabilityWindowDetailPage() {
  const av = useAvailabilityDetail()
  const { closed, window_, loading, error, showLinkPanel, setShowLinkPanel, openLinkPanel, matches, ro } = av

  if (!loading && !window_) {
    return (
      <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh' }}>
        <div className="container" style={{ paddingTop: 48, textAlign: 'center', color: 'var(--muted)' }}>
          Window not found.{' '}
          <Link href="/admin/availability" style={{ color: 'var(--blue-mid)' }}>
            Back to windows
          </Link>
        </div>
      </div>
    )
  }

  if (!loading && closed) {
    return (
      <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh' }}>
        <div className="container" data-testid="other-team" style={{ paddingTop: 48, textAlign: 'center', color: 'var(--muted)' }}>
          This request is for a team you don’t coach.{' '}
          <Link href="/admin/availability" style={{ color: 'var(--blue-mid)' }}>
            Back to windows
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <DetailStyles />

      {/* ── HERO ── */}
      <DetailHero av={av} />

      <div className="container" style={{ paddingTop: 0 }}>

        {error && (
          <div style={{
            background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.28)',
            color: 'rgb(var(--c-red-soft))', padding: '12px 16px', borderRadius: 8,
            fontSize: 13, marginTop: 20, marginBottom: 0,
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <span>&#9888;</span> {error}
          </div>
        )}

        {/* ── SUMMARY BAR ── */}
        <SummaryBar av={av} />

        {/* ── PLAYER RESPONSES ── */}
        <PlayerResponses av={av} />

        {/* ── MATCHES SECTION ── */}
        <div className="avd-section-header">
          <span className="avd-section-label">Linked Matches</span>
          <div className="avd-section-line" />
          {!loading && (
            <span className="badge badge-muted">{matches.length}</span>
          )}
          {!loading && (
            <button
              className="btn btn-ghost"
              style={{ fontSize: 12, padding: '6px 14px', minHeight: 32 }}
              onClick={() => showLinkPanel ? setShowLinkPanel(false) : openLinkPanel()}
              {...ro}
            >
              {showLinkPanel ? '✕ Close' : '+ Link Match'}
            </button>
          )}
        </div>

        {/* ── LINK PANEL ── */}
        {showLinkPanel && <LinkPanel av={av} />}

        <MatchList av={av} />
      </div>
    </div>
  )
}
