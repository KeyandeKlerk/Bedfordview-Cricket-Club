export function PlayerSkeleton() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
      <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(59,130,246,0.07)', flexShrink: 0 }} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ height: 13, width: '40%', background: 'rgba(59,130,246,0.06)', borderRadius: 4 }} />
        <div style={{ height: 11, width: '60%', background: 'rgba(59,130,246,0.04)', borderRadius: 4 }} />
      </div>
      <div style={{ height: 22, width: 54, background: 'rgba(59,130,246,0.05)', borderRadius: 5 }} />
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────
