export function WindowSkeleton() {
  return (
    <div style={{
      background: 'rgb(var(--c-veil) / 0.02)',
      border: '1px solid var(--border)',
      borderRadius: 12,
      padding: '18px 20px',
      marginBottom: 10,
    }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ height: 15, width: '50%', background: 'rgb(var(--c-blue-mid) / 0.07)', borderRadius: 4 }} />
        <div style={{ height: 12, width: '35%', background: 'rgb(var(--c-blue-mid) / 0.05)', borderRadius: 4 }} />
        <div style={{ height: 12, width: '45%', background: 'rgb(var(--c-blue-mid) / 0.04)', borderRadius: 4 }} />
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
          <div style={{ height: 36, width: 130, background: 'rgb(var(--c-blue-mid) / 0.06)', borderRadius: 8 }} />
          <div style={{ height: 36, width: 100, background: 'rgb(var(--c-blue-mid) / 0.04)', borderRadius: 8 }} />
        </div>
      </div>
    </div>
  )
}
