import Link from 'next/link'
import { formatDateRange, formatDeadline } from '../_lib/format'
import type { DetailState } from '../_lib/useAvailabilityDetail'

export function DetailHero({ av }: { av: DetailState }) {
  const { window_, loading, open } = av
  return (
    <div className="avd-hero">
      <div className="container">
        <div className="avd-hero-inner">
          <Link href="/admin/availability" className="avd-back">
            &larr; Availability Windows
          </Link>
          <div className="avd-eyebrow">Availability</div>
          {loading ? (
            <div style={{ height: 36, width: '55%', background: 'rgb(var(--c-blue-mid) / 0.07)', borderRadius: 6, marginBottom: 10 }} />
          ) : window_ ? (
            <>
              <div className="avd-title">{window_.title}</div>
              <div className="avd-hero-meta">
                <span>{formatDateRange(window_.starts_on, window_.ends_on)}</span>
                <span className="avd-hero-meta-sep" />
                <span>Deadline: {formatDeadline(window_.deadline)}</span>
                <span className="avd-hero-meta-sep" />
                {window_.season && (
                  <span className="badge badge-blue">{window_.season.name}</span>
                )}
                <span className={`badge ${open ? 'badge-green' : 'badge-muted'}`}>
                  {open ? 'Open' : 'Closed'}
                </span>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
