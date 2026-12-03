'use client'
import { usePlayersAdmin } from './_lib/usePlayersAdmin'
import { PlayersStyles } from './_components/PlayersStyles'
import { PlayersHero } from './_components/PlayersHero'
import { PlayersList } from './_components/PlayersList'
import { EditPlayerModal } from './_components/EditPlayerModal'
import { DeactivateModal } from './_components/DeactivateModal'

export default function AdminPlayersPage() {
  const pa = usePlayersAdmin()

  return (
    <>
      <PlayersStyles />

      <div className="ap-page">

        <PlayersHero pa={pa} />

        <PlayersList pa={pa} />
      </div>

      {/* Edit / New player modal */}
      {pa.editPlayer !== null && <EditPlayerModal pa={pa} />}

      {/* Deactivate confirmation */}
      {pa.deactivateTarget && <DeactivateModal pa={pa} />}
    </>
  )
}
