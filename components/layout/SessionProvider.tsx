'use client'
import { createContext, useContext, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import type { Session } from '@/lib/db/session'

export interface ClubIdentity {
  name: string
  shortName: string
  logoUrl: string | null
}

const SessionContext = createContext<Session | null>(null)
const ClubContext = createContext<ClubIdentity>({ name: 'Cricket Club', shortName: 'CC', logoUrl: null })

/** Server-resolved session (from app/layout.tsx); refreshes server components on auth changes. */
export default function SessionProvider({ session, club, children }: { session: Session; club: ClubIdentity; children: React.ReactNode }) {
  const router = useRouter()

  useEffect(() => {
    const { data: { subscription } } = createBrowserDb().auth.onAuthStateChange((event) => {
      // INITIAL_SESSION fires on subscribe; the server already rendered with it.
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return
      router.refresh()
    })
    return () => subscription.unsubscribe()
  }, [router])

  return (
    <SessionContext.Provider value={session}>
      <ClubContext.Provider value={club}>{children}</ClubContext.Provider>
    </SessionContext.Provider>
  )
}

export function useSession(): Session {
  const s = useContext(SessionContext)
  if (!s) throw new Error('useSession must be used inside <SessionProvider>')
  return s
}

export function useClub(): ClubIdentity {
  return useContext(ClubContext)
}
