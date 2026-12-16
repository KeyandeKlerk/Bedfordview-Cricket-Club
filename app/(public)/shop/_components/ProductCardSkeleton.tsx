export function ProductCardSkeleton() {
  return (
    <div style={{
      background: 'rgb(var(--c-veil) / 0.02)',
      border: '1px solid var(--border)',
      borderRadius: 16,
      overflow: 'hidden',
    }}>
      <div style={{ height: 200, background: 'rgb(var(--c-blue-mid) / 0.05)' }} />
      <div style={{ padding: '16px 18px' }}>
        <div style={{ height: 16, width: '70%', background: 'rgb(var(--c-blue-mid) / 0.07)', borderRadius: 4, marginBottom: 8 }} />
        <div style={{ height: 20, width: '40%', background: 'rgb(var(--c-blue-mid) / 0.07)', borderRadius: 4, marginBottom: 12 }} />
        <div style={{ display: 'flex', gap: 6 }}>
          {[1,2,3,4].map(i => (
            <div key={i} style={{ height: 32, width: 44, background: 'rgb(var(--c-blue-mid) / 0.05)', borderRadius: 6 }} />
          ))}
        </div>
      </div>
    </div>
  )
}
