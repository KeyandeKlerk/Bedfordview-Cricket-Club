import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'
import { listSquad, type SquadPlayer } from '@/lib/db/people'
import { getWords } from '@/lib/wording-server'
import PageHeader from '@/components/ui/PageHeader'
import PlayersList from './_components/PlayersList'

async function loadAll(): Promise<SquadPlayer[]> {
  const db = await createServerDb()
  const out: SquadPlayer[] = []
  for (let page = 0; page < 20; page++) {
    const rows = await listSquad(db, { page })
    out.push(...rows)
    if (rows.length < 100) break
  }
  return out
}

/** Everyone who plays (redesign §5.4; was /squad). Names follow the junior protection setting (public_players). */
export default async function PlayersPage() {
  const w = await getWords()
  const db = await createServerDb()
  const [players, settings] = await Promise.all([loadAll().catch(() => []), getClubSettings(db).catch(() => null)])
  return (
    <div className="page">
      <div className="container" style={{ paddingBottom: 80, maxWidth: 760 }}>
        <PageHeader title="Players" description={`Players at ${settings?.name ?? `the ${w.org}`}.`} />
        <PlayersList players={players} />
      </div>
    </div>
  )
}
