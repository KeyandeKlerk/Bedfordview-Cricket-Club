import Link from 'next/link'
import CreateProfileCard from '@/components/dashboard/CreateProfileCard'
import { formatDate } from '../_lib/format'
import { moduleOn } from '@/lib/modules'
import type { DashboardData } from '../_lib/loadDashboard'
import { getWords } from '@/lib/wording-server'

export async function LeftColumn({ d }: { d: DashboardData }) {
  const w = await getWords()
  const { session, isScorerRole, settings, upcomingAll, liveMatch, upcoming, cardState, windows, responseMap, enabled } = d
  const matchesOn = moduleOn(enabled, 'matches')
  const scoringOn = moduleOn(enabled, 'scoring')
  return (
          <div className="db-col-left">

            {/* Live match */}
            {liveMatch && (matchesOn || isScorerRole) && (
              <div className="live-card">
                <div className="live-pill"><span className="live-dot" /> Match in progress</div>
                <div className="live-teams">
                  {settings.short_name} <span className="live-vs">vs</span> {liveMatch.opponent?.canonical_name ?? 'Unknown'}
                </div>
                <div className="live-actions">
                  {matchesOn && <Link href={`/matches/${liveMatch.id}`} className="btn btn-ghost">Watch Live</Link>}
                  {isScorerRole && (
                    <Link href={`/admin/matches/${liveMatch.id}/score`} className="btn btn-primary">Open Scorer →</Link>
                  )}
                </div>
              </div>
            )}

            {cardState !== 'none' && <CreateProfileCard state={cardState} />}

            {/* Upcoming fixtures card */}
            {matchesOn && <div className="db-card">
              <div className="db-card-head">
                <span className="db-card-title">Upcoming Fixtures</span>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{upcomingAll.length} scheduled</span>
              </div>
              <div className="db-card-body">
                {upcoming.length === 0 ? (
                  <div className="empty-state">
                    No upcoming fixtures.{' '}
                    {isScorerRole && (
                      <Link href="/admin/matches/new" style={{ color: 'var(--blue-mid)', textDecoration: 'none', fontWeight: 600 }}>Create one →</Link>
                    )}
                  </div>
                ) : upcoming.map(m => (
                  <div key={m.id} className="match-card">
                    <div className="match-card-accent" />
                    <div className="match-card-body">
                      <div className="match-card-info">
                        <div className="match-vs">{settings.short_name} vs {m.opponent?.canonical_name ?? 'TBC'}</div>
                        <div className="match-meta">
                          {formatDate(m.match_date)}
                          <span className="match-meta-sep" />
                          {m.overs_per_innings} overs
                          <span className="format-pill">{m.match_format === 't20' ? 'T20' : 'OD'}</span>
                        </div>
                      </div>
                      {isScorerRole && scoringOn && (
                        <Link href={`/admin/matches/${m.id}/score`} className="score-btn">Score →</Link>
                      )}
                    </div>
                  </div>
                ))}
                {isScorerRole && <Link href="/admin/matches/new" className="all-link">+ New fixture →</Link>}
              </div>
            </div>}

            {/* Availability windows card */}
            {windows.length > 0 && (
              <div className="db-card">
                <div className="db-card-head">
                  <span className="db-card-title">Availability</span>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>{windows.length} open</span>
                </div>
                <div className="db-card-body">
                  {!session.playerId && (
                    <div style={{
                      padding: '12px 14px', borderRadius: 10, marginBottom: 12,
                      background: 'rgb(var(--c-gold) / 0.07)', border: '1px solid rgb(var(--c-gold) / 0.25)',
                      fontSize: 13, color: 'rgb(var(--c-amber))', display: 'flex', alignItems: 'center', gap: 10,
                    }}>
                      <span style={{ flexShrink: 0 }}>⚠️</span>
                      <span>
                        <Link href="/claim-profile" style={{ color: 'rgb(var(--c-amber))', fontWeight: 700 }}>Claim your {w.person} profile</Link>
                        {' '}to submit availability.
                      </span>
                    </div>
                  )}
                  {windows.map(w => {
                    const response = responseMap[w.id]
                    const deadlineDate = new Date(w.deadline)
                    // eslint-disable-next-line react-hooks/purity -- server component, rendered per request
                    const hoursLeft = Math.round((deadlineDate.getTime() - Date.now()) / 3600000)
                    const isUrgent = hoursLeft < 24
                    const STATUS_LABEL: Record<string, string> = {
                      available: '✅ Available',
                      unavailable: '❌ Unavailable',
                      tentative: '❓ Tentative',
                      mixed: '🔀 Mixed answers',
                      partial: '⏳ Not finished',
                    }
                    return (
                      <Link key={w.id} href={`/availability/${w.id}`} style={{ textDecoration: 'none', display: 'block', marginBottom: 10 }}>
                        <div style={{
                          padding: '13px 14px', borderRadius: 10,
                          background: response ? 'rgb(var(--c-veil) / 0.02)' : 'rgb(var(--c-blue-mid) / 0.06)',
                          border: `1px solid ${response ? 'var(--border)' : 'rgb(var(--c-blue-mid) / 0.3)'}`,
                          display: 'flex', alignItems: 'center', gap: 12, transition: 'border-color 0.15s',
                        }}>
                          <div style={{
                            width: 34, height: 34, borderRadius: 9, flexShrink: 0,
                            background: response ? 'rgb(var(--c-veil) / 0.04)' : 'rgb(var(--c-blue-mid) / 0.15)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15,
                          }}>
                            {response ? ({ available: '✅', unavailable: '❌', mixed: '🔀', partial: '⏳' } as Record<string, string>)[response] ?? '❓' : '📅'}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)', marginBottom: 2 }}>{w.title}</div>
                            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                              {new Date(w.starts_on).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}
                              {' — '}
                              {new Date(w.ends_on).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            {response ? (
                              <span style={{ fontSize: 11, fontWeight: 700, color: response === 'available' ? 'rgb(var(--c-green-soft))' : response === 'unavailable' ? 'rgb(var(--c-red-soft))' : 'rgb(var(--c-amber-pale))' }}>
                                {STATUS_LABEL[response]}
                              </span>
                            ) : (
                              <span style={{ fontSize: 11, fontWeight: 700, color: isUrgent ? 'rgb(var(--c-red-soft))' : 'rgb(var(--c-ink-soft))' }}>
                                {isUrgent ? `${hoursLeft}h left` : `${Math.floor(hoursLeft / 24)}d left`}
                              </span>
                            )}
                            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{response === 'partial' ? 'Finish →' : response ? 'Tap to change' : 'Respond →'}</div>
                          </div>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
  )
}
