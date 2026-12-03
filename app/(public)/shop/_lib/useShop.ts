'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClub, useClubStatus, useSession } from '@/components/layout/SessionProvider'
import { canRenew } from '@/lib/membership'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { createOrder, listMemberships, listProducts, type Membership, type Product } from '@/lib/db/commerce'
import { getClubSettings, getEntitlements, hasFeature } from '@/lib/db/club'
import { getMyPlayer, listMyDependants } from '@/lib/db/people'
import { toDbError } from '@/lib/db/errors'
import {
  addToCart as addItem, cartCount as countItems, cartToLines, cartTotalCents, formatMoney, formatShippingAddress, setQty,
  validateCustomer, type CartItem,
} from '@/lib/shop'

import type { Buyer } from './types'

export function useShop() {
  const router = useRouter()
  const db = useMemo(() => createBrowserDb(), [])
  const { userId, email: sessionEmail } = useSession()
  const club = useClub()
  const { readOnly } = useClubStatus()
  const roTitle = readOnly ? READ_ONLY_HINT : undefined
  const [currency, setCurrency] = useState('ZAR')
  const formatPrice = (cents: number) => formatMoney(cents, currency)

  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [shopOff, setShopOff] = useState(false)
  const [cart, setCart] = useState<CartItem[]>([])
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({})
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Membership state
  const [memberships, setMemberships] = useState<{ playerId: string; current: Membership | null } | undefined>(undefined)
  const [activeMembershipForm, setActiveMembershipForm] = useState<string | null>(null)
  const [memForm, setMemForm] = useState({ customerName: '', customerEmail: '' })
  const [memSubmitting, setMemSubmitting] = useState(false)
  const [memSubmitError, setMemSubmitError] = useState<string | null>(null)

  // "Who is this for?": the signed-in user's own player plus their dependants.
  const [buyers, setBuyers] = useState<Buyer[]>([])
  const [orderingForPlayerId, setOrderingForPlayerId] = useState<string | null>(null)

  const [form, setForm] = useState({
    customerName: '',
    customerEmail: '',
    phone: '',
    street: '',
    city: '',
    province: '',
    postalCode: '',
  })

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        if (userId) {
          const ent = await getEntitlements(db)
          if (!hasFeature(ent, 'shop')) { if (!cancelled) setShopOff(true); return }
        }
        const [prods, settings] = await Promise.all([listProducts(db), getClubSettings(db)])
        if (cancelled) return
        setProducts(prods)
        setCurrency(settings.currency)
        if (userId) {
          const [me, deps] = await Promise.all([getMyPlayer(db, userId), listMyDependants(db)])
          if (cancelled) return
          const list: Buyer[] = []
          if (me) list.push({ id: me.id, name: `${me.first_name} ${me.last_name}` })
          for (const d of deps) list.push({ id: d.id, name: `${d.first_name} ${d.last_name}` })
          setBuyers(list)
          // ?for=<player> (renewal reminders) preselects that player when the caller may order for them.
          const wanted = new URLSearchParams(window.location.search).get('for')
          setOrderingForPlayerId(list.some(b => b.id === wanted) ? wanted : (me?.id ?? list[0]?.id ?? null))
          const name = me ? `${me.first_name} ${me.last_name}` : ''
          setForm(prev => ({ ...prev, customerEmail: sessionEmail ?? '', customerName: name }))
          setMemForm({ customerName: name, customerEmail: sessionEmail ?? '' })
        }
      } catch (e) {
        if (!cancelled) setLoadError(toDbError(e).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [db, userId, sessionEmail])

  // Membership state for whoever is currently selected.
  useEffect(() => {
    if (!userId || !orderingForPlayerId) return
    const playerId = orderingForPlayerId
    let cancelled = false
    listMemberships(db, { playerId })
      .then(rows => {
        if (cancelled) return
        const now = Date.now()
        const active = rows.find(m => m.status === 'active' && (!m.valid_until || new Date(m.valid_until).getTime() > now))
        setMemberships({ playerId, current: active ?? rows.find(m => m.status === 'pending') ?? null })
      })
      .catch(() => { if (!cancelled) setMemberships(undefined) })
    return () => { cancelled = true }
  }, [db, userId, orderingForPlayerId])

  const membership = userId && memberships?.playerId === orderingForPlayerId ? memberships.current : null
  const renewable = canRenew(membership)

  const kitProducts = products.filter(p => p.category === 'kit')
  const membershipProducts = products.filter(p => p.category === 'membership')

  async function handleMembershipJoin(product: Product, e: React.FormEvent) {
    e.preventDefault()
    if (!orderingForPlayerId) { setMemSubmitError('Choose the player this membership is for.'); return }
    const invalid = validateCustomer({ name: memForm.customerName, email: memForm.customerEmail })
    if (invalid) { setMemSubmitError(invalid); return }
    setMemSubmitting(true)
    setMemSubmitError(null)
    try {
      // The tier comes from products.membership_tier, resolved inside the RPC.
      const created = await createOrder(
        db,
        [{ product_id: product.id, qty: 1 }],
        { name: memForm.customerName.trim(), email: memForm.customerEmail.trim() },
        orderingForPlayerId,
      )
      router.push(`/membership/order/${created.orderId}`)
    } catch (err) {
      setMemSubmitError(toDbError(err).message)
      setMemSubmitting(false)
    }
  }

  function selectSize(productId: string, size: string) {
    setSelectedSizes(prev => ({ ...prev, [productId]: size }))
  }

  function addToCart(product: Product) {
    const size = selectedSizes[product.id]
    if (!size && (product.sizes ?? []).length > 0) return // must pick a size
    setCart(prev => addItem(prev, { productId: product.id, name: product.name, size: size || '', unitCents: product.price_cents }))
  }

  function removeFromCart(productId: string, size: string) {
    setCart(prev => setQty(prev, productId, size, 0))
  }

  function updateQty(productId: string, size: string, qty: number) {
    setCart(prev => setQty(prev, productId, size, qty))
  }

  const cartTotal = cartTotalCents(cart)
  const cartCount = countItems(cart)

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault()
    if (cart.length === 0) return
    const customer = {
      name: form.customerName.trim(),
      email: form.customerEmail.trim(),
      phone: form.phone.trim(),
      shipping_address: formatShippingAddress(form),
    }
    const invalid = validateCustomer(customer)
    if (invalid) { setSubmitError(invalid); return }
    setSubmitting(true)
    setSubmitError(null)
    try {
      // Browser client: a guest's rate limit keys on their own IP, not the server's.
      const created = await createOrder(db, cartToLines(cart), customer, userId ? orderingForPlayerId ?? undefined : undefined)
      if (created.guestAccessToken) {
        router.push(`/order?token=${encodeURIComponent(created.guestAccessToken)}`)
      } else {
        router.push(`/shop/order/${created.orderId}`)
      }
    } catch (err) {
      setSubmitError(toDbError(err).message)
      setSubmitting(false)
    }
  }
  return {
    db, userId, sessionEmail, club, readOnly, roTitle, currency, setCurrency, formatPrice, products, setProducts, loading, setLoading, loadError, setLoadError, shopOff, setShopOff, cart, setCart, selectedSizes, setSelectedSizes, checkoutOpen, setCheckoutOpen, submitting, setSubmitting, submitError, setSubmitError, memberships, setMemberships, activeMembershipForm, setActiveMembershipForm, memForm, setMemForm, memSubmitting, setMemSubmitting, memSubmitError, setMemSubmitError, buyers, setBuyers, orderingForPlayerId, setOrderingForPlayerId, form, setForm, membership, renewable, kitProducts, membershipProducts, handleMembershipJoin, selectSize, addToCart, removeFromCart, updateQty, cartTotal, cartCount, handleCheckout
  }
}

export type ShopState = ReturnType<typeof useShop>
