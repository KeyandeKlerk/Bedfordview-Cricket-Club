import ModuleGate from '@/components/ModuleGate'
import { guardSection } from '@/lib/auth/guard'

export const dynamic = 'force-dynamic'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardSection('availability')
  return <ModuleGate module="team_management">{children}</ModuleGate>
}
