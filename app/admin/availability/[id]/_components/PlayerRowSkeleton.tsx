export function PlayerRowSkeleton() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '12px 0',
      borderBottom: '1px solid var(--border)',
    }}>
      <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgb(var(--c-blue-mid) / 0.07)', flexShrink: 0 }} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ height: 13, width: '38%', background: 'rgb(var(--c-blue-mid) / 0.06)', borderRadius: 4 }} />
        <div style={{ height: 11, width: '55%', background: 'rgb(var(--c-blue-mid) / 0.04)', borderRadius: 4 }} />
      </div>
      <div style={{ height: 22, width: 70, background: 'rgb(var(--c-blue-mid) / 0.05)', borderRadius: 5 }} />
    </div>
  )
}

// ── Main page ────────────────────────────────────────────────────────────────
