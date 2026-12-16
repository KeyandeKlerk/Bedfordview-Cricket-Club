import ModuleGate from '@/components/ModuleGate'
import { SELLING } from '@/lib/modules'
import { guardSection } from '@/lib/auth/guard'

export const dynamic = 'force-dynamic'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardSection('products')
  return <ModuleGate module={SELLING}>{children}</ModuleGate>
}
