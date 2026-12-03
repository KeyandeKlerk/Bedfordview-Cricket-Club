import { redirect } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getSession, hasCapability } from '@/lib/db/session'

export const dynamic = 'force-dynamic'

/** Server guard: the squad manager is for coaches and admins only. */
export default async function PlayersLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession(await createServerDb())
  if (!session.userId) redirect('/login')
  if (!hasCapability(session, 'coach')) redirect('/dashboard')
  return <>{children}</>
}
