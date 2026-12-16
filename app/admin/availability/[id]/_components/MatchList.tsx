import { matchLabel } from '@/lib/cricket/match-label'
import Link from 'next/link'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { formatMatchDate } from '../_lib/format'
import type { DetailState } from '../_lib/useAvailabilityDetail'

export function MatchList({ av }: { av: DetailState }) {
  const { readOnly, ro, canChange, matches, selections, loading, showLinkPanel, setShowLinkPanel, unlinkingId, openLinkPanel, handleUnlink } = av
  return (
    <>
      {loading ? (
        <>
          {[1,2].map(i => (
            <div key={i} style={{
              background: 'rgb(var(--c-veil) / 0.02)', border: '1px solid var(--border)',
              borderRadius: 12, padding: '16px 18px', marginBottom: 10,
            }}>
              <div style={{ height: 15, width: '48%', background: 'rgb(var(--c-blue-mid) / 0.07)', borderRadius: 4, marginBottom: 8 }} />
              <div style={{ height: 12, width: '35%', background: 'rgb(var(--c-blue-mid) / 0.05)', borderRadius: 4, marginBottom: 14 }} />
              <div style={{ height: 36, width: 120, background: 'rgb(var(--c-blue-mid) / 0.06)', borderRadius: 8 }} />
            </div>
          ))}
        </>
      ) : matches.length === 0 ? (
        <div className="avd-empty">
          No matches linked yet.{' '}
          <button
            onClick={() => showLinkPanel ? setShowLinkPanel(false) : openLinkPanel()}
            style={{ color: 'var(--blue-mid)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', fontSize: 'inherit' }}
            {...ro}
          >
            Link a match &rarr;
          </button>
        </div>
      ) : (
        matches.map(match => {
          const hasSelections = !!selections[match.id]
          const category = match.team.category
          return (
            <div key={match.id} className="avd-match-card">
              <div className="avd-match-card-header">
                <div className="avd-match-vs">
                  vs {match.opponent?.canonical_name ?? 'Unknown'}
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
                  {category && (
                    <span className={`badge ${category === 'senior' ? 'badge-blue' : 'badge-gold'}`}>
                      {category.charAt(0).toUpperCase() + category.slice(1)}
                    </span>
                  )}
                  <span className="badge badge-muted">{matchLabel(match)}</span>
                </div>
              </div>
              <div className="avd-match-meta">
                <span>&#128197;</span>
                {formatMatchDate(match.match_date)}
              </div>
              {canChange(match) && <div className="avd-match-sel-status">
                <span
                  className="avd-match-sel-dot"
                  style={{
                    background: hasSelections ? 'rgb(var(--c-green))' : 'rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k)))',
                    boxShadow: hasSelections ? '0 0 6px rgb(var(--c-green) / 0.6)' : 'none',
                  }}
                />
                {hasSelections ? (
                  <span style={{ color: 'rgb(var(--c-green-soft))', fontSize: 12, fontWeight: 600 }}>XI selected</span>
                ) : (
                  <span style={{ color: 'var(--muted)', fontSize: 12 }}>XI not selected yet</span>
                )}
              </div>}
              <div className="avd-match-actions">
                {canChange(match) && (
                  <Link
                    href={`/admin/matches/${match.id}/select`}
                    className="btn btn-primary"
                    style={{ fontSize: 13, padding: '10px 18px', minHeight: 40 }}
                  >
                    Select XI &rarr;
                  </Link>
                )}
                <Link
                  href={`/matches/${match.id}`}
                  className="btn btn-ghost"
                  style={{ fontSize: 13, padding: '10px 18px', minHeight: 40 }}
                >
                  View Match
                </Link>
                {canChange(match) && <button
                  className="btn btn-ghost"
                  style={{ fontSize: 13, padding: '10px 18px', minHeight: 40, color: 'rgb(var(--c-red-soft))', borderColor: 'rgb(var(--c-red) / 0.25)' }}
                  onClick={() => handleUnlink(match.id)}
                  disabled={unlinkingId === match.id || readOnly}
                  title={readOnly ? READ_ONLY_HINT : undefined}
                >
                  {unlinkingId === match.id ? 'Unlinking…' : 'Unlink'}
                </button>}
              </div>
            </div>
          )
        })
      )}
    </>
  )
}
