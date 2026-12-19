'use client'
import { createContext, useContext, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import type { Session } from '@/lib/db/session'
import { CLUB_OK, type ClubStatus } from '@/lib/club-status'
import type { EnabledModules } from '@/lib/modules'
import { wordsFor, type Words } from '@/lib/wording'

export interface ClubIdentity {
  name: string
  shortName: string
  logoUrl: string | null
  /** IANA zone the club plays in (share text and calendar links write times in it). */
  timezone?: string
  /** club or school: see useWords. */
  clientType?: string
}

const SessionContext = createContext<Session | null>(null)
const ClubStatusContext = createContext<ClubStatus>(CLUB_OK)
const ModulesContext = createContext<EnabledModules>(null)
const ClubContext = createContext<ClubIdentity>({ name: 'Cricket Club', shortName: 'CC', logoUrl: null })

/** Server-resolved session (from app/layout.tsx); refreshes server components on auth changes. */
export default function SessionProvider({ session, club, clubStatus = CLUB_OK, modules = null, children }: { session: Session; club: ClubIdentity; clubStatus?: ClubStatus; modules?: EnabledModules; children: React.ReactNode }) {
  const router = useRouter()

  useEffect(() => {
    const { data: { subscription } } = createBrowserDb().auth.onAuthStateChange((event) => {
      // INITIAL_SESSION fires on subscribe; the server already rendered with it.
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return
      // Offline (the scorer's cached page): a refresh would fall back to a full navigation and lose the page.
      if (navigator.onLine === false) return
      router.refresh()
    })
    return () => subscription.unsubscribe()
  }, [router])

  return (
    <SessionContext.Provider value={session}>
      <ClubContext.Provider value={club}>
        <ClubStatusContext.Provider value={clubStatus}>
          <ModulesContext.Provider value={modules}>{children}</ModulesContext.Provider>
        </ClubStatusContext.Provider>
      </ClubContext.Provider>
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

/** "club" or "school", "player" or "learner" for this client. */
export function useWords(): Words {
  return wordsFor(useContext(ClubContext).clientType)
}

export function useClubStatus(): ClubStatus {
  return useContext(ClubStatusContext)
}

/** The club's modules (null = could not be read, or outside the provider): pass to `moduleOn`. */
export function useModules(): EnabledModules {
  return useContext(ModulesContext)
}
