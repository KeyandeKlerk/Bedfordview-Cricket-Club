import { guardSection } from '@/lib/auth/guard'

export const dynamic = 'force-dynamic'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardSection('settings')
  return <>{children}</>
}
