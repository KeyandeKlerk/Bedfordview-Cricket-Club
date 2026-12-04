import { redirect } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getSession } from '@/lib/db/session'
import SessionGuard from '@/components/layout/SessionGuard'

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await getSession(await createServerDb())
  if (!session.userId) redirect('/login')
  return (
    <>
      <SessionGuard />
      {children}
    </>
  )
}
