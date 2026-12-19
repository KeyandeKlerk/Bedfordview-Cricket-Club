import ModuleGate from '@/components/ModuleGate'
import { guardSection } from '@/lib/auth/guard'

export const dynamic = 'force-dynamic'

/** Guardians' addresses and bulk changes are for admins; the players section itself is open to coaches. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardSection('users')
  return <ModuleGate module="juniors">{children}</ModuleGate>
}
