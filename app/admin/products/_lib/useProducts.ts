'use client'
import { useEffect, useState, useCallback } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { toDbError } from '@/lib/db/errors'
import { PAGE_SIZE } from '@/lib/db/paging'
import { deleteProduct, listProductsAdmin, upsertProduct, type Product } from '@/lib/db/commerce'
import { getEntitlements, hasFeature } from '@/lib/db/club'
import { productInput } from './products'

export function useProducts() {
  const { readOnly } = useClubStatus()
  // Products can still be managed when the shop is off; staff are told why customers can't buy (P3-4).
  const [shopOff, setShopOff] = useState(false)
  useEffect(() => {
    getEntitlements(createBrowserDb()).then(e => setShopOff(!hasFeature(e, 'shop'))).catch(() => {})
  }, [])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [editTarget, setEditTarget] = useState<Partial<Product> | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)

  const loadProducts = useCallback(async () => {
    try {
      const db = createBrowserDb()
      const rows: Product[] = []
      for (let page = 0; page < 20; page++) {
        const chunk = await listProductsAdmin(db, { page })
        rows.push(...chunk)
        if (chunk.length < PAGE_SIZE) break
      }
      setProducts(rows)
    } catch (e) { setPageError(toDbError(e).message) }
    setLoading(false)
  }, [])

  /* eslint-disable react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch */
  useEffect(() => { loadProducts() }, [loadProducts])
  /* eslint-enable react-hooks/set-state-in-effect */

  async function handleToggleActive(product: Product) {
    setPageError(null)
    try {
      const updated = await upsertProduct(createBrowserDb(), { ...productInput(product), is_active: !product.is_active })
      setProducts(prev => prev.map(p => p.id === product.id ? updated : p))
    } catch (e) { setPageError(toDbError(e).message) }
  }

  async function handleSave(data: Partial<Product>) {
    setSaving(true)
    setSaveError(null)
    try {
      await upsertProduct(createBrowserDb(), {
        id: isNew ? undefined : editTarget?.id,
        name: (data.name ?? '').trim(),
        description: data.description?.trim() || null,
        category: data.category ?? 'kit',
        membership_tier: data.category === 'membership' ? (data.membership_tier ?? '').trim() : null,
        price_cents: data.price_cents ?? 0,
        sizes: data.category === 'kit' ? (data.sizes ?? []) : null,
        image_path: data.image_path?.trim() || null,
        is_active: data.is_active ?? true,
      })
      await loadProducts()
      setEditTarget(null)
    } catch (e) {
      setSaveError(toDbError(e).message)
    }
    setSaving(false)
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteProduct(createBrowserDb(), deleteTarget.id)
      setProducts(prev => prev.filter(p => p.id !== deleteTarget.id))
      setDeleteTarget(null)
    } catch (e) { setDeleteError(toDbError(e).message) }
    setDeleting(false)
  }

  const kitProducts = products.filter(p => p.category === 'kit')
  const membershipProducts = products.filter(p => p.category === 'membership')

  return {
    readOnly, shopOff, setShopOff, products, setProducts, loading, setLoading, editTarget, setEditTarget, isNew, setIsNew, deleteTarget, setDeleteTarget, saving, setSaving, deleting, setDeleting, saveError, setSaveError, deleteError, setDeleteError, pageError, setPageError, loadProducts, handleToggleActive, handleSave, handleDelete, kitProducts, membershipProducts
  }
}

export type ProductsState = ReturnType<typeof useProducts>
