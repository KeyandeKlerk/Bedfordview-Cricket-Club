export function ProductSkeleton() {
  return (
    <div style={{
      background: 'rgb(var(--c-veil) / 0.02)',
      border: '1px solid var(--border)',
      borderRadius: 12,
      padding: '18px 20px',
      marginBottom: 10,
    }}>
      <div style={{ height: 16, width: '45%', background: 'rgb(var(--c-blue-mid) / 0.07)', borderRadius: 4, marginBottom: 8 }} />
      <div style={{ height: 12, width: '25%', background: 'rgb(var(--c-blue-mid) / 0.05)', borderRadius: 4 }} />
    </div>
  )
}
