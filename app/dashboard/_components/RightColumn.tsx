import Link from 'next/link'
import { canRenew } from '@/lib/membership'
import { formatDate } from '../_lib/format'
import { moduleOn } from '@/lib/modules'
import type { DashboardData } from '../_lib/loadDashboard'

export function RightColumn({ d }: { d: DashboardData }) {
  const { session, settings, recentAll, recent, email, fullName, initials, roleLabel, membership, enabled } = d
  const matchesOn = moduleOn(enabled, 'matches')
  const membershipsOn = moduleOn(enabled, 'memberships')
  return (
          <div className="db-col-right">

            {/* Profile + membership card */}
            <div className="db-card">
              <div className="db-card-head">
                <span className="db-card-title">My Profile</span>
              </div>
              <div className="db-card-body">
                <div className="profile-avatar">{initials}</div>
                <div className="profile-name">{fullName}</div>
                <div className="profile-email">{email}</div>
                <div className="profile-role-badge">
                  <span className="profile-role-dot" />
                  {roleLabel}
                </div>

                {(membershipsOn || membership?.is_member) && (
                  <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                    {membership?.is_member ? (
                      <div style={{
                        padding: '12px 14px', borderRadius: 10,
                        background: 'rgb(var(--c-green) / 0.08)', border: '1px solid rgb(var(--c-green) / 0.24)',
                        display: 'flex', alignItems: 'center', gap: 10,
                      }}>
                        <span style={{ fontSize: 16, flexShrink: 0 }}>✓</span>
                        <div>
                          <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 12, color: 'rgb(var(--c-green-soft))', marginBottom: 1 }}>
                            Active Member
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                            {(membership.tier ?? 'member').charAt(0).toUpperCase() + (membership.tier ?? 'member').slice(1)}
                            {membership.valid_until ? ` · until ${new Date(membership.valid_until).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}` : ''}
                          </div>
                        </div>
                        {membershipsOn && canRenew({ status: 'active', valid_until: membership.valid_until }) && (
                          <Link href={`/club/membership?for=${session.playerId}`} data-testid="dashboard-renew" className="btn btn-ghost" style={{ marginLeft: 'auto', fontSize: 12, padding: '6px 12px', minHeight: 32 }}>
                            Renew →
                          </Link>
                        )}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>No active membership this season.</div>
                        <Link href={session.playerId ? `/club/membership?for=${session.playerId}` : '/club/membership'} className="btn btn-ghost" style={{ fontSize: 12, padding: '7px 14px', minHeight: 34, display: 'inline-flex', alignItems: 'center' }}>
                          Join this season →
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {moduleOn(enabled, 'scoring') && <Link href="/stats" style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  marginTop: 14, padding: '9px 12px',
                  background: 'rgba(37,99,235,0.07)', border: '1px solid rgb(var(--c-blue-mid) / 0.18)',
                  borderRadius: 8, fontFamily: 'var(--font-display)',
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase',
                  color: 'rgb(var(--c-blue-bright))', textDecoration: 'none',
                  transition: 'border-color 0.15s, background 0.15s', minHeight: 40,
                }}>
                  Statistics <span>→</span>
                </Link>}
              </div>
            </div>

            {/* Recent results card */}
            {matchesOn && <div className="db-card">
              <div className="db-card-head">
                <span className="db-card-title">Recent Results</span>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{recentAll.length} played</span>
              </div>
              <div className="db-card-body">
                {recent.length === 0 ? (
                  <div className="empty-state">No results yet.</div>
                ) : recent.map(m => (
                  <Link href={`/matches/${m.id}`} key={m.id} className="match-card">
                    <div className="match-card-accent" style={{ background: 'var(--accent)' }} />
                    <div className="match-card-body">
                      <div className="match-card-info">
                        <div className="match-vs">{settings.short_name} vs {m.opponent?.canonical_name ?? 'Unknown'}</div>
                        <div className="match-meta">{formatDate(m.match_date)}</div>
                      </div>
                      {m.result_text && <span className="match-result">{m.result_text}</span>}
                    </div>
                  </Link>
                ))}
                <Link href="/matches?view=results" className="all-link">View all results →</Link>
              </div>
            </div>}

          </div>
  )
}
