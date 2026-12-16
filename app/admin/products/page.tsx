'use client'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { useModules } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { useProducts } from './_lib/useProducts'
import { ProductsStyles } from './_components/ProductsStyles'
import { ProductSkeleton } from './_components/ProductSkeleton'
import { ProductCard } from './_components/ProductCard'
import { ProductModal } from './_components/ProductModal'
import { DeleteModal } from './_components/DeleteModal'

export default function AdminProductsPage() {
  const { readOnly, loading, editTarget, setEditTarget, isNew, setIsNew, deleteTarget, setDeleteTarget, saving, deleting, saveError, setSaveError, deleteError, setDeleteError, pageError, handleToggleActive, handleSave, handleDelete, kitProducts, membershipProducts } = useProducts()

  const modules = useModules()

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <ProductsStyles />

      <div className="prod-hero">
        <div className="container">
          <div className="prod-hero-inner">
            <div>
              <div className="prod-eyebrow">Admin</div>
              <div className="prod-title">Products</div>
            </div>
            <button
              className="btn btn-primary"
              onClick={() => { setIsNew(true); setEditTarget({}); setSaveError(null) }}
              disabled={readOnly}
              title={readOnly ? READ_ONLY_HINT : undefined}
            >
              + Add Product
            </button>
          </div>
        </div>
      </div>

      <div className="container" style={{ paddingTop: 8 }}>
        {pageError && (
          <div className="error-banner">
            <span>⚠</span> {pageError}
          </div>
        )}

        {moduleOn(modules, 'shop') && (
          <>
            <div className="prod-section-head">
              <span className="prod-section-label">Playing Kit</span>
              <div className="prod-section-line" />
              <span className="badge badge-blue">{kitProducts.length}</span>
            </div>

            {loading ? (
              <>
                <ProductSkeleton />
                <ProductSkeleton />
              </>
            ) : kitProducts.length === 0 ? (
              <div style={{ color: 'var(--muted)', fontSize: 13, padding: '16px 0' }}>
                No kit products yet.
              </div>
            ) : (
              kitProducts.map(p => (
                <ProductCard
                  key={p.id}
                  product={p}
                  onEdit={() => { setIsNew(false); setEditTarget(p); setSaveError(null) }}
                  onDelete={() => { setDeleteError(null); setDeleteTarget(p) }}
                  readOnly={readOnly}
                  onToggle={() => handleToggleActive(p)}
                />
              ))
            )}
          </>
        )}

        {moduleOn(modules, 'memberships') && (
          <>
            <div className="prod-section-head" style={{ marginTop: 32 }}>
              <span className="prod-section-label">Membership Tiers</span>
              <div className="prod-section-line" />
              <span className="badge badge-blue">{membershipProducts.length}</span>
            </div>

            {loading ? (
              <>
                <ProductSkeleton />
                <ProductSkeleton />
              </>
            ) : membershipProducts.length === 0 ? (
              <div style={{ color: 'var(--muted)', fontSize: 13, padding: '16px 0' }}>
                No membership products yet.
              </div>
            ) : (
              membershipProducts.map(p => (
                <ProductCard
                  key={p.id}
                  product={p}
                  onEdit={() => { setIsNew(false); setEditTarget(p); setSaveError(null) }}
                  onDelete={() => { setDeleteError(null); setDeleteTarget(p) }}
                  readOnly={readOnly}
                  onToggle={() => handleToggleActive(p)}
                />
              ))
            )}
          </>
        )}
      </div>

      {editTarget !== null && (
        <ProductModal
          product={editTarget}
          onClose={() => setEditTarget(null)}
          onSave={handleSave}
          saving={saving}
          error={saveError}
          isNew={isNew}
          readOnly={readOnly}
        />
      )}

      {deleteTarget && (
        <DeleteModal
          product={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
          deleting={deleting}
          readOnly={readOnly}
          error={deleteError}
        />
      )}
    </div>
  )
}
