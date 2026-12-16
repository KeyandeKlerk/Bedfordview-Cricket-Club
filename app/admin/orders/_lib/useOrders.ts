'use client'
import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useSession } from '@/components/layout/SessionProvider'
import { toDbError } from '@/lib/db/errors'
import { PAGE_SIZE } from '@/lib/db/paging'
import { hasCapability } from '@/lib/db/session'
import { listMemberships, listOrdersAdminWithItems, type AdminOrder as Order } from '@/lib/db/commerce'
import { PAGE_LIMIT, ROWS_PER_PAGE } from './orders'
import { hasProofPending } from './orders'
import { reconcile, unpaidOlderThan } from './reconciliation'
import { computeStats, filterOrders, monthlyRevenueFor, sizeBreakdownFor } from './orderStats'

export function useOrders() {
  const { readOnly } = useClubStatus()
  const isAdmin = hasCapability(useSession(), 'admin')
  const [allOrders, setAllOrders] = useState<Order[]>([])
  const [activeMemberships, setActiveMemberships] = useState(0)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [proofOnly, setProofOnly] = useState(false)
  const [view, setView] = useState<'orders' | 'reconcile'>('orders')
  const [reconFrom, setReconFrom] = useState(() => new Date().toISOString().slice(0, 8) + '01')
  const [reconTo, setReconTo] = useState(() => new Date().toISOString().slice(0, 10))
  const [unpaidDays, setUnpaidDays] = useState(7)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const db = createBrowserDb()
      const rows: Order[] = []
      for (let pg = 0; pg < PAGE_LIMIT; pg++) {
        const chunk = await listOrdersAdminWithItems(db, { page: pg })
        rows.push(...chunk)
        if (chunk.length < PAGE_SIZE) break
      }
      setAllOrders(rows)
      let active = 0
      for (let pg = 0; pg < PAGE_LIMIT; pg++) {
        const chunk = await listMemberships(db, { page: pg })
        active += chunk.filter(m => m.status === 'active').length
        if (chunk.length < PAGE_SIZE) break
      }
      setActiveMemberships(active)
    } catch (e) { setError(toDbError(e).message) }
    setLoading(false)
  }, [])

  /* eslint-disable react-hooks/set-state-in-effect -- initial load; state is set after awaited fetches */
  useEffect(() => { load() }, [load])
  /* eslint-enable react-hooks/set-state-in-effect */

  const orders = useMemo(
    () => filterOrders(allOrders, { statusFilter, typeFilter, dateFrom, dateTo, search, proofOnly }),
    [allOrders, statusFilter, typeFilter, dateFrom, dateTo, search, proofOnly],
  )

  const total = orders.length
  const pageOrders = orders.slice((page - 1) * ROWS_PER_PAGE, page * ROWS_PER_PAGE)

  const proofCount = useMemo(() => allOrders.filter(hasProofPending).length, [allOrders])
  const recon = useMemo(() => reconcile(allOrders, { from: reconFrom, to: reconTo }), [allOrders, reconFrom, reconTo])
  const unpaidOld = useMemo(() => unpaidOlderThan(allOrders, unpaidDays, new Date()), [allOrders, unpaidDays])
  const reconExportHref = `/api/orders/export?${new URLSearchParams({ basis: 'paid', ...(reconFrom && { from: reconFrom }), ...(reconTo && { to: reconTo }) })}`

  const stats = useMemo(() => computeStats(allOrders, activeMemberships), [allOrders, activeMemberships])

  const monthlyRevenue = useMemo(() => monthlyRevenueFor(allOrders), [allOrders])

  const sizeBreakdown = useMemo(() => sizeBreakdownFor(allOrders), [allOrders])

  function handleSearchChange(val: string) {
    setSearchInput(val)
    if (searchTimeout.current) clearTimeout(searchTimeout.current)
    searchTimeout.current = setTimeout(() => {
      setSearch(val)
      setPage(1)
    }, 400)
  }

  function applyFilter(key: string, val: string) {
    if (key === 'status') setStatusFilter(val)
    if (key === 'type') setTypeFilter(val)
    setPage(1)
  }

  // Transitions run as RPCs; reload so statuses, paid dates and membership counts all come from the database.
  function handleDone() {
    load()
  }

  const exportHref = `/api/orders/export?${new URLSearchParams({
    ...(dateFrom && { from: dateFrom }),
    ...(dateTo && { to: dateTo }),
  })}`

  const totalPages = Math.ceil(total / ROWS_PER_PAGE)

  return {
    readOnly, isAdmin, loading, error, setError, expandedId, setExpandedId, page, setPage,
    proofOnly, setProofOnly, proofCount, view, setView, reconFrom, setReconFrom, reconTo, setReconTo, unpaidDays, setUnpaidDays,
    recon, unpaidOld, reconExportHref,
    statusFilter, typeFilter, dateFrom, setDateFrom, dateTo, setDateTo, searchInput,
    handleSearchChange, applyFilter, handleDone, exportHref, pageOrders, total, totalPages,
    stats, monthlyRevenue, sizeBreakdown,
  }
}

export type OrdersState = ReturnType<typeof useOrders>
