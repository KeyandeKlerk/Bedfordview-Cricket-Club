import Link from 'next/link'
import { getAdminLinks, getScorerLinks, getShopLinks } from '../_lib/links'
import { moduleOn } from '@/lib/modules'
import type { DashboardData } from '../_lib/loadDashboard'
import { getWords } from '@/lib/wording-server'

export async function RolePanels({ d }: { d: DashboardData }) {
  const w = await getWords()
  const { isAdminRole, isCoachRole, isShopRole, hasToolsPanel, enabled, hasOrders, setupSteps, setupDone, allSetupDone, pendingOrderCount } = d
  const shopLinks = isShopRole ? getShopLinks(enabled, { hasOrders }) : []
  return (
      <section className="db-bottom-section container">

          <div className="db-bottom-panel">
            <div className="db-bottom-panel-head">
              <span style={{ fontSize: 14 }}>👨‍👩‍👧</span>
              <span className="db-bottom-panel-title">Family</span>
            </div>
            <div className="db-tiles">
              <Link href="/dashboard/family" className="db-tile">
                <div className="db-tile-icon">👨‍👩‍👧</div>
                <div className="db-tile-label">Family</div>
                <div className="db-tile-sub">Manage dependents</div>
              </Link>
              <Link href="/dashboard/privacy" className="db-tile">
                <div className="db-tile-icon">🔒</div>
                <div className="db-tile-label">Privacy</div>
                <div className="db-tile-sub">Consents, your data</div>
              </Link>
              {isCoachRole && moduleOn(enabled, 'juniors') && (
                <Link href="/dashboard/safeguarding" className="db-tile" data-testid="safeguarding-tile">
                  <div className="db-tile-icon">🛡️</div>
                  <div className="db-tile-label">Safeguarding</div>
                  <div className="db-tile-sub">Your checks</div>
                </Link>
              )}
            </div>
          </div>

          {isCoachRole && !allSetupDone && (
            <div style={{
              background: 'var(--panel)', border: '1px solid var(--border)',
              borderRadius: 6, padding: '20px 24px', marginBottom: 24,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{w.Org} Setup</div>
                <span style={{ fontSize: 13, color: 'var(--muted)' }}>{setupDone} of {setupSteps.length} complete</span>
              </div>
              <div style={{ height: 6, background: 'var(--surface)', borderRadius: 3, marginBottom: 16, overflow: 'hidden' }}>
                <div style={{
                  height: '100%',
                  width: `${(setupDone / setupSteps.length) * 100}%`,
                  background: 'var(--blue-mid)', borderRadius: 3,
                }} />
              </div>
              <Link href="/admin/setup" style={{ color: 'var(--blue-mid)', fontWeight: 600, fontSize: 14 }}>
                Continue setup →
              </Link>
            </div>
          )}

          {isAdminRole && (
            <div className="db-bottom-panel">
              <div className="db-bottom-panel-head">
                <span style={{ fontSize: 14 }}>⚙</span>
                <span className="db-bottom-panel-title">Admin Panel</span>
              </div>
              <div className="db-tiles">
                {getAdminLinks(enabled, w).map(link => (
                  <Link key={link.href} href={link.href} className="db-tile">
                    <div className="db-tile-icon">{link.icon}</div>
                    <div className="db-tile-label">{link.label}</div>
                    <div className="db-tile-sub">{link.sub}</div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {shopLinks.length > 0 && (
            <div className="db-bottom-panel">
              <div className="db-bottom-panel-head">
                <span style={{ fontSize: 14 }}>🛒</span>
                <span className="db-bottom-panel-title">Shop Panel</span>
                {pendingOrderCount > 0 && (
                  <span className="db-pending-badge">{pendingOrderCount} pending</span>
                )}
              </div>
              <div className="db-tiles">
                {shopLinks.map(link => (
                  <Link key={link.href} href={link.href} className="db-tile">
                    <div className="db-tile-icon">{link.icon}</div>
                    <div className="db-tile-label">{link.label}</div>
                    <div className="db-tile-sub">{link.sub}</div>
                    {link.href === '/admin/orders' && pendingOrderCount > 0 && (
                      <span className="db-tile-badge">{pendingOrderCount}</span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {hasToolsPanel && (
            <div className="db-bottom-panel">
              <div className="db-bottom-panel-head">
                <span style={{ fontSize: 14 }}>⚡</span>
                <span className="db-bottom-panel-title">Match Tools</span>
              </div>
              <div className="db-tiles">
                {getScorerLinks(enabled).map(link => (
                  <Link key={link.href} href={link.href} className="db-tile">
                    <div className="db-tile-icon">{link.icon}</div>
                    <div className="db-tile-label">{link.label}</div>
                    <div className="db-tile-sub">{link.sub}</div>
                  </Link>
                ))}
              </div>
            </div>
          )}

      </section>
  )
}
