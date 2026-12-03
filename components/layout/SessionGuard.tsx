'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'

/**
 * Listens for client-side session expiry and redirects to /login.
 * Prevents the split-session edge case where the page renders (server cookie
 * valid) but subsequent mutations fail with RLS errors (browser JWT expired).
 */
export default function SessionGuard() {
  const router = useRouter()

  useEffect(() => {
    const db = createBrowserDb()
    const { data: { subscription } } = db.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') router.replace('/login')
    })

    // Validate against the server on mount — catches stale or forged cookies
    // that pass the server layout check but are rejected by Supabase auth.
    // No connection is not a signed-out session: the scorer's offline shell (public/sw.js) reopens pages offline.
    db.auth.getUser().then(({ data: { user }, error }) => {
      if (user || navigator.onLine === false || error?.name === 'AuthRetryableFetchError') return
      router.replace('/login')
    })

    return () => subscription.unsubscribe()
  }, [router])

  return null
}
