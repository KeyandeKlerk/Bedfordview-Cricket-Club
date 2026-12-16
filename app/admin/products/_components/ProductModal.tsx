import DialogFrame from '@/components/ui/DialogFrame'
import { useModules } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { useState, useId } from 'react'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { createBrowserDb } from '@/lib/supabase/browser'
import { uploadImage } from '@/lib/db/content'
import type { Product } from '@/lib/db/commerce'
import { ALL_SIZES } from '../_lib/products'

interface ProductModalProps {
  product: Partial<Product> | null
  onClose: () => void
  onSave: (product: Partial<Product>) => Promise<void>
  saving: boolean
  error: string | null
  isNew: boolean
  readOnly: boolean
}

export function ProductModal({ product, onClose, onSave, saving, error, isNew, readOnly }: ProductModalProps) {
  const uid = useId()
  const modules = useModules()
  const kitOn = moduleOn(modules, 'shop')
  const [form, setForm] = useState<Partial<Product>>(() => ({
    name: '', description: '', image_path: '', category: kitOn ? 'kit' : 'membership', membership_tier: kitOn ? null : '',
    price_cents: 0, sizes: [], is_active: true, ...product,
  }))
  const [priceInput, setPriceInput] = useState(
    product?.price_cents ? (product.price_cents / 100).toFixed(2) : ''
  )
  const [uploading, setUploading] = useState(false)
  const [priceError, setPriceError] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const roTitle = readOnly ? READ_ONLY_HINT : undefined

  async function handleUpload(file: File | undefined) {
    if (!file) return
    setUploading(true); setUploadError(null)
    try {
      const url = await uploadImage(createBrowserDb(), 'product-images', file)
      setForm(prev => ({ ...prev, image_path: url }))
    } catch (e) { setUploadError(toDbError(e).message) }
    setUploading(false)
  }

  function toggleSize(s: string) {
    setForm(prev => ({
      ...prev,
      sizes: prev.sizes?.includes(s)
        ? prev.sizes.filter(x => x !== s)
        : [...(prev.sizes || []), s],
    }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cents = Math.round(parseFloat(priceInput || '0') * 100)
    if (!Number.isFinite(cents) || cents < 0) { setPriceError('Enter a valid price.'); return }
    setPriceError(null)
    await onSave({ ...form, price_cents: cents })
  }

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
      <DialogFrame label={isNew ? 'Add product' : 'Edit product'} onClose={onClose} style={{
        background: 'var(--panel)',
        border: '1px solid rgb(var(--c-blue-mid) / 0.25)',
        borderRadius: '20px 20px 0 0',
        padding: '20px 20px 32px',
        width: '100%',
        maxWidth: 560,
        maxHeight: '92vh',
        overflowY: 'auto',
        position: 'relative',
      }}>
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 3,
          background: 'linear-gradient(90deg, #2563eb, rgb(var(--c-sky)), transparent)',
          borderRadius: '20px 20px 0 0',
        }} />
        {/* Drag handle */}
        <div style={{
          width: 36, height: 4, borderRadius: 2,
          background: 'rgb(var(--c-blue-mid) / 0.3)',
          margin: '8px auto 16px',
        }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
            {isNew ? 'Add Product' : 'Edit Product'}
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: 4 }}
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {isNew && (
            <div style={{ marginBottom: 16 }}>
              <label htmlFor={`${uid}-1`}>Category</label>
              <select id={`${uid}-1`}
                className="select"
                value={form.category}
                onChange={e => setForm(prev => ({ ...prev, category: e.target.value, membership_tier: e.target.value === 'membership' ? (prev.membership_tier ?? '') : null }))}
              >
                {kitOn && <option value="kit">Kit</option>}
                {moduleOn(modules, 'memberships') && <option value="membership">Membership</option>}
              </select>
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <label htmlFor={`${uid}-2`}>Product Name</label>
            <input id={`${uid}-2`}
              className="input"
              required
              value={form.name || ''}
              onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. Playing Shirt"
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label htmlFor={`${uid}-3`}>Description</label>
            <textarea id={`${uid}-3`}
              className="input"
              rows={2}
              value={form.description || ''}
              onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
              placeholder="Short product description"
              style={{ resize: 'vertical' }}
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <div>
              <label htmlFor={`${uid}-4`}>Price (Rands)</label>
              <input id={`${uid}-4`}
                className="input"
                type="number"
                step="0.01"
                min="0"
                required
                value={priceInput}
                onChange={e => setPriceInput(e.target.value)}
                placeholder="450.00"
              />
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label htmlFor={`${uid}-5`}>Image</label>
            <input id={`${uid}-5`}
              className="input"
              value={form.image_path || ''}
              onChange={e => setForm(prev => ({ ...prev, image_path: e.target.value }))}
              placeholder="https://..."
            />
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Upload product image"
              disabled={readOnly || uploading}
              title={roTitle}
              onChange={e => handleUpload(e.target.files?.[0])}
              style={{ marginTop: 8, fontSize: 12 }}
            />
            {uploading && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Uploading…</div>}
            {uploadError && <div style={{ fontSize: 12, color: 'rgb(var(--c-red-soft))', marginTop: 4 }}>{uploadError}</div>}
          </div>

          {form.category === 'kit' && (
            <div style={{ marginBottom: 16 }}>
              <label id={`${uid}-sizes`}>Available Sizes</label>
              <div role="group" aria-labelledby={`${uid}-sizes`} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {ALL_SIZES.map(s => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={!!form.sizes?.includes(s)}
                    onClick={() => toggleSize(s)}
                    style={{
                      padding: '10px 16px',
                      borderRadius: 8,
                      border: `1px solid ${form.sizes?.includes(s) ? 'rgb(var(--c-blue-bright) / 0.5)' : 'var(--border)'}`,
                      background: form.sizes?.includes(s) ? 'rgba(37,99,235,0.2)' : 'rgb(var(--c-veil) / 0.02)',
                      color: form.sizes?.includes(s) ? 'rgb(var(--c-ink-soft))' : 'var(--muted)',
                      fontFamily: 'var(--font-display)',
                      fontSize: 13, fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.15s',
                      minHeight: 44, minWidth: 48,
                      touchAction: 'manipulation',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {form.category === 'membership' && (
            <div style={{ marginBottom: 16 }}>
              <label htmlFor={`${uid}-6`}>Membership Tier</label>
              <input id={`${uid}-6`}
                className="input"
                required
                value={form.membership_tier ?? ''}
                onChange={e => setForm(prev => ({ ...prev, membership_tier: e.target.value }))}
                placeholder="e.g. Senior"
              />
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
            <button
              type="button"
              onClick={() => setForm(prev => ({ ...prev, is_active: !prev.is_active }))}
              style={{
                width: 44, height: 24, borderRadius: 12,
                background: form.is_active ? '#2563eb' : 'rgb(var(--c-veil) / 0.1)',
                border: `1px solid ${form.is_active ? 'rgb(var(--c-blue-bright) / 0.5)' : 'var(--border)'}`,
                cursor: 'pointer',
                position: 'relative',
                transition: 'background 0.2s',
                flexShrink: 0,
              }}
              aria-label={form.is_active ? 'Deactivate product' : 'Activate product'}
            >
              <span style={{
                position: 'absolute',
                top: 2, left: form.is_active ? 22 : 2,
                width: 18, height: 18, borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.2s',
                boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
              }} />
            </button>
            <span style={{ fontSize: 13, color: form.is_active ? 'var(--text)' : 'var(--muted)' }}>
              {form.is_active ? 'Active — visible in shop' : 'Inactive — hidden from shop'}
            </span>
          </div>

          {(priceError ?? error) && (
            <div style={{
              background: 'rgb(var(--c-red) / 0.1)',
              border: '1px solid rgb(var(--c-red) / 0.28)',
              color: 'rgb(var(--c-red-soft))',
              padding: '10px 14px',
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 16,
            }}>
              {priceError ?? error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: 1, padding: 12, borderRadius: 9,
                border: '1px solid var(--border)',
                background: 'rgb(var(--c-veil) / 0.03)',
                color: 'var(--muted)',
                cursor: 'pointer',
                fontFamily: 'var(--font-display)',
                fontSize: 13, fontWeight: 700,
                minHeight: 44,
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || uploading || readOnly}
              title={roTitle}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              {saving ? 'Saving...' : isNew ? 'Add Product' : 'Save Changes'}
            </button>
          </div>
        </form>
      </DialogFrame>
    </div>
  )
}
