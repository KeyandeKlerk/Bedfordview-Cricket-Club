import DialogFrame from '@/components/ui/DialogFrame'
import { READ_ONLY_HINT } from '@/lib/club-status'
import type { Product } from '@/lib/db/commerce'

interface DeleteModalProps {
  product: Product
  onClose: () => void
  onConfirm: () => void
  deleting: boolean
  readOnly: boolean
  error: string | null
}

export function DeleteModal({ product, onClose, onConfirm, deleting, readOnly, error }: DeleteModalProps) {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 999,
        background: 'rgb(var(--c-scrim) / calc(0.88 * var(--scrim-k)))',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        backdropFilter: 'blur(4px)',
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <DialogFrame label="Delete product" onClose={onClose} style={{
        background: 'var(--panel)',
        border: '1px solid rgb(var(--c-red) / 0.3)',
        borderRadius: '20px 20px 0 0',
        padding: '20px 24px 36px',
        maxWidth: 480, width: '100%',
        position: 'relative',
      }}>
        <div style={{
          width: 36, height: 4, borderRadius: 2,
          background: 'rgb(var(--c-red) / 0.25)',
          margin: '0 auto 20px',
        }} />
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 3,
          background: 'linear-gradient(90deg, rgb(var(--c-red)), transparent)',
          borderRadius: '20px 20px 0 0',
        }} />
        <div style={{ fontSize: 28, marginBottom: 14 }}>🗑</div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, marginBottom: 8 }}>
          Delete product?
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16, lineHeight: 1.6 }}>
          Delete <strong style={{ color: 'var(--text)' }}>{product.name}</strong>?
          This cannot be undone.
        </div>
        <div style={{
          background: 'rgb(var(--c-red) / 0.07)',
          border: '1px solid rgb(var(--c-red) / 0.18)',
          borderRadius: 7, padding: '9px 12px',
          fontSize: 12, color: 'rgb(var(--c-red-soft) / 0.7)',
          marginBottom: 22, lineHeight: 1.5,
        }}>
          Consider deactivating the product instead to preserve order history.
        </div>
        {error && (
          <div style={{ background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.28)', color: 'rgb(var(--c-red-soft))', padding: '10px 14px', borderRadius: 8, fontSize: 13, marginBottom: 16 }}>
            {error}
          </div>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={onClose}
            style={{
              flex: 1, padding: 12, borderRadius: 9,
              border: '1px solid var(--border)',
              background: 'rgb(var(--c-veil) / 0.03)',
              color: 'var(--muted)', cursor: 'pointer',
              fontFamily: 'var(--font-display)',
              fontSize: 13, fontWeight: 700, minHeight: 44,
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={deleting || readOnly}
            title={readOnly ? READ_ONLY_HINT : undefined}
            style={{
              flex: 1, padding: 12, borderRadius: 9,
              background: 'rgb(var(--c-red) / 0.15)',
              border: '1px solid rgb(var(--c-red) / 0.35)',
              color: 'rgb(var(--c-red-soft))', cursor: 'pointer',
              fontFamily: 'var(--font-display)',
              fontSize: 13, fontWeight: 700, minHeight: 44,
              opacity: deleting ? 0.5 : 1,
            }}
          >
            {deleting ? 'Deleting...' : 'Yes, delete'}
          </button>
        </div>
      </DialogFrame>
    </div>
  )
}
