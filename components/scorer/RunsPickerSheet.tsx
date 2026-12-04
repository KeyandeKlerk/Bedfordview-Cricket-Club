'use client'
import DialogFrame from '@/components/ui/DialogFrame'

/** Runs off the bat beyond the pad's 0–4 and 6. The DB caps runs_off_bat at 7. */
export default function RunsPickerSheet({ onPick, onClose }: { onPick: (runs: 5 | 6 | 7) => void; onClose: () => void }) {
  const btn: React.CSSProperties = {
    minHeight: 56, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)',
    color: 'var(--text)', fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 20,
    cursor: 'pointer', touchAction: 'manipulation',
  }
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 900, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
      <div style={{ flex: 1, background: 'rgba(0,0,0,0.6)' }} onClick={onClose} />
      <DialogFrame label="More runs" onClose={onClose} style={{ background: 'var(--surface)', borderTop: '1px solid var(--border)', borderRadius: '14px 14px 0 0', padding: 16, paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: 12 }}>More runs</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <button style={btn} onClick={() => onPick(5)}>5</button>
          <button style={btn} onClick={() => onPick(6)}>6 (all run)</button>
          <button style={btn} onClick={() => onPick(7)}>7</button>
        </div>
        <button className="btn" style={{ width: '100%', minHeight: 44, marginTop: 12, justifyContent: 'center' }} onClick={onClose}>Cancel</button>
      </DialogFrame>
    </div>
  )
}
