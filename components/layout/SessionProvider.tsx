'use client'
import { createContext, useContext, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import type { Session } from '@/lib/db/session'

const SessionContext = createContext<Session | null>(null)

/** Server-resolved session (from app/layout.tsx); refreshes server components on auth changes. */
export default function SessionProvider({ session, children }: { session: Session; children: React.ReactNode }) {
  const router = useRouter()

  useEffect(() => {
    const { data: { subscription } } = createBrowserDb().auth.onAuthStateChange((event) => {
      // INITIAL_SESSION fires on subscribe; the server already rendered with it.
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return
      router.refresh()
    })
    return () => subscription.unsubscribe()
  }, [router])

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
}

export function useSession(): Session {
  const s = useContext(SessionContext)
  if (!s) throw new Error('useSession must be used inside <SessionProvider>')
  return s
}
