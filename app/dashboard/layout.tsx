import { redirect } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getSession } from '@/lib/db/session'
import SessionGuard from '@/components/layout/SessionGuard'
import ClubStatusBanner from '@/components/layout/ClubStatusBanner'
import NotificationBell from '@/components/layout/NotificationBell'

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
      <ClubStatusBanner />
      <div style={{ position: 'fixed', top: 14, right: 14, zIndex: 200 }}>
        <NotificationBell userId={session.userId} />
      </div>
      {children}
    </>
  )
}
