import { matchLabel } from '@/lib/cricket/match-label'
import { formatMatchDate } from '../_lib/format'
import { READ_ONLY_HINT } from '@/lib/club-status'
import type { DetailState } from '../_lib/useAvailabilityDetail'

export function LinkPanel({ av }: { av: DetailState }) {
  const { readOnly, unlinkableMatches, linkPanelLoading, linkPanelError, linkingId, showAllUnlinked, setShowAllUnlinked, handleLink } = av
  return (
        <div style={{
          background: 'rgb(var(--c-bg-deep) / 0.95)',
          border: '1px solid rgb(var(--c-blue-mid) / 0.22)',
          borderRadius: 12,
          padding: '18px 18px 14px',
          marginBottom: 16,
          position: 'relative',
          overflow: 'hidden',
        }}>
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, height: 2,
            background: 'linear-gradient(90deg, var(--blue), var(--accent-text), transparent)',
          }} />
          <div style={{
            fontFamily: 'var(--font-display)', fontSize: 12, fontWeight: 800,
            letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--accent-text)',
            marginBottom: 14,
          }}>
            Link a Match
          </div>
          {linkPanelError && (
            <div style={{
              background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.28)',
              color: 'rgb(var(--c-red-soft))', padding: '10px 14px', borderRadius: 8,
              fontSize: 13, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <span>&#9888;</span> {linkPanelError}
            </div>
          )}
          {linkPanelLoading ? (
            <div style={{ color: 'var(--muted)', fontSize: 13, padding: '12px 0' }}>Loading matches…</div>
          ) : unlinkableMatches.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 13, padding: '8px 0' }}>
              No unlinked upcoming matches found.
            </div>
          ) : (
            <>
              {(showAllUnlinked ? unlinkableMatches : unlinkableMatches.slice(0, 8)).map(match => {
                const category = match.team.category
                return (
                  <div key={match.id} style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '10px 0', borderBottom: '1px solid rgb(var(--c-blue-mid) / 0.07)',
                    flexWrap: 'wrap',
                  }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700,
                        color: 'var(--text)', letterSpacing: '-0.01em',
                      }}>
                        vs {match.opponent?.canonical_name ?? 'Unknown'}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span>&#128197; {formatMatchDate(match.match_date)}</span>
                        {category && (
                          <span className={`badge ${category === 'senior' ? 'badge-blue' : 'badge-gold'}`} style={{ fontSize: 10 }}>
                            {category.charAt(0).toUpperCase() + category.slice(1)}
                          </span>
                        )}
                        <span className="badge badge-muted" style={{ fontSize: 10 }}>{matchLabel(match)}</span>
                      </div>
                    </div>
                    <button
                      className="btn btn-primary"
                      style={{ fontSize: 12, padding: '7px 14px', minHeight: 34, flexShrink: 0 }}
                      onClick={() => handleLink(match.id)}
                      disabled={linkingId === match.id || readOnly}
                      title={readOnly ? READ_ONLY_HINT : undefined}
                    >
                      {linkingId === match.id ? 'Linking…' : 'Link'}
                    </button>
                  </div>
                )
              })}
              {!showAllUnlinked && unlinkableMatches.length > 8 && (
                <button
                  className="btn btn-ghost"
                  style={{ fontSize: 12, padding: '7px 14px', minHeight: 34, marginTop: 10 }}
                  onClick={() => setShowAllUnlinked(true)}
                >
                  Show all {unlinkableMatches.length} matches
                </button>
              )}
            </>
          )}
        </div>
  )
}
