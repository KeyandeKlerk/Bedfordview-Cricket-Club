'use client'
import Link from 'next/link'
import { useModules } from '@/components/layout/SessionProvider'
import { moduleOn, SELLING } from '@/lib/modules'

/** A link back to the shop (or, without one, membership), for order pages: they stay open when selling is switched off, the shop does not. */
export default function ShopLink({ className, children }: { className?: string; children: React.ReactNode }) {
  const enabled = useModules()
  if (!moduleOn(enabled, SELLING)) return null
  return <Link href={moduleOn(enabled, 'shop') ? '/club/shop' : '/club/membership'} className={className}>{children}</Link>
}
