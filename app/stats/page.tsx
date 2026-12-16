import StatsContent from '@/components/StatsContent'
import { getClubSettings } from '@/lib/db/club'
import { getSession } from '@/lib/db/session'
import { juniorListsShown } from '@/lib/junior-protection'
import { createServerDb } from '@/lib/supabase/server'

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ category?: string; team?: string }> }) {
  const { category, team } = await searchParams
  const db = await createServerDb()
  const [settings, session] = await Promise.all([getClubSettings(db).catch(() => null), getSession(db).catch(() => null)])
  return (
    <StatsContent key={`${category}:${team}`} initialCategory={category === 'junior' ? 'junior' : 'senior'} initialTeam={typeof team === 'string' ? team : undefined}
      juniorLists={juniorListsShown(settings?.junior_display, session?.capabilities ?? [])} />
  )
}
