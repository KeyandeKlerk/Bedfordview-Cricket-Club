export function ProductSkeleton() {
  return (
    <div style={{
      background: 'rgba(255,255,255,0.02)',
      border: '1px solid var(--border)',
      borderRadius: 12,
      padding: '18px 20px',
      marginBottom: 10,
    }}>
      <div style={{ height: 16, width: '45%', background: 'rgba(59,130,246,0.07)', borderRadius: 4, marginBottom: 8 }} />
      <div style={{ height: 12, width: '25%', background: 'rgba(59,130,246,0.05)', borderRadius: 4 }} />
    </div>
  )
}
