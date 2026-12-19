/** Shown on demo deployments (DEPLOYMENT_KIND=demo, P3-5): data resets nightly; the persona logins are public. */
export default function DemoBanner() {
  return (
    <div role="note" data-testid="demo-banner"
      style={{ position: 'fixed', top: 'var(--nav-h)', left: 0, right: 0, zIndex: 90, background: 'rgb(var(--c-sky) / 0.12)', borderBottom: '1px solid rgb(var(--c-sky) / 0.3)', color: 'var(--text)', fontSize: 12, padding: '6px 16px', textAlign: 'center', lineHeight: 1.5 }}>
      Demo site — data resets every night. Sign in as <code>admin@local.test</code>, <code>coach@local.test</code>,{' '}
      <code>scorer@local.test</code> or <code>player@local.test</code> with password <code>Password123!</code>
    </div>
  )
}
