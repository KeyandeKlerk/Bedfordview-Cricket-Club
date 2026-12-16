import ModuleGate from '@/components/ModuleGate'
import { guardSection } from '@/lib/auth/guard'

export const dynamic = 'force-dynamic'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardSection('memberships')
  return <ModuleGate module="memberships">{children}</ModuleGate>
}
