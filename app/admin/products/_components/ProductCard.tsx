import { READ_ONLY_HINT } from '@/lib/club-status'
import { useSession } from '@/components/layout/SessionProvider'
import { hasCapability } from '@/lib/db/session'
import type { Product } from '@/lib/db/commerce'
import { formatPrice } from '../_lib/products'

export function ProductCard({
  product,
  onEdit,
  onDelete,
  onToggle,
  readOnly,
}: {
  product: Product
  onEdit: () => void
  onDelete: () => void
  onToggle: () => void
  readOnly: boolean
}) {
  const ro = { disabled: readOnly, title: readOnly ? READ_ONLY_HINT : undefined }
  const isAdmin = hasCapability(useSession(), 'admin')
  return (
    <div className={`prod-card${product.is_active ? '' : ' inactive'}`}>
      <div className="prod-card-info">
        <div className="prod-card-name">{product.name}</div>
        <div className="prod-card-price">{formatPrice(product.price_cents)}</div>
        {product.sizes && product.sizes.length > 0 && (
          <div className="prod-card-meta">
            {product.sizes.map(s => (
              <span key={s} className="size-chip">{s}</span>
            ))}
          </div>
        )}
        {product.membership_tier && (
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>{product.membership_tier} tier</div>
        )}
      </div>

      <div className="prod-card-actions">
        <button
          className="toggle-btn"
          onClick={onToggle}
          aria-label={product.is_active ? 'Deactivate' : 'Activate'}
          {...ro}
          style={{ background: product.is_active ? '#2563eb' : 'rgb(var(--c-veil) / 0.1)' }}
        >
          <span className="knob" style={{ left: product.is_active ? 20 : 2 }} />
        </button>
        <button className="prod-action-btn" onClick={onEdit} {...ro}>
          Edit
        </button>
        {isAdmin && (
          <button className="prod-action-btn danger" onClick={onDelete} {...ro}>
            Delete
          </button>
        )}
      </div>
    </div>
  )
}
