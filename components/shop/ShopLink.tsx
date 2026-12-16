'use client'
import Link from 'next/link'
import { useModules } from '@/components/layout/SessionProvider'
import { moduleOn, SELLING } from '@/lib/modules'

/** A link back to the shop, for order pages: they stay open when the shop is switched off, the shop does not. */
export default function ShopLink({ className, children }: { className?: string; children: React.ReactNode }) {
  if (!moduleOn(useModules(), SELLING)) return null
  return <Link href="/shop" className={className}>{children}</Link>
}
