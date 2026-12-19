export function PlayerRowSkeleton() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '12px 16px', borderBottom: '1px solid var(--border)',
      minHeight: 56,
    }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgb(var(--c-blue-mid) / 0.07)', flexShrink: 0 }} />
      <div style={{ flex: 1 }}>
        <div style={{ height: 13, width: '50%', background: 'rgb(var(--c-blue-mid) / 0.07)', borderRadius: 4, marginBottom: 6 }} />
        <div style={{ height: 10, width: '30%', background: 'rgb(var(--c-blue-mid) / 0.04)', borderRadius: 4 }} />
      </div>
      <div style={{ height: 22, width: 72, background: 'rgb(var(--c-blue-mid) / 0.05)', borderRadius: 20 }} />
    </div>
  )
}
