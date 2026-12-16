import ModuleGate from '@/components/ModuleGate'
import { guardSection } from '@/lib/auth/guard'

export const dynamic = 'force-dynamic'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardSection('matches', ['scorer'])
  return <ModuleGate module="matches">{children}</ModuleGate>
}
