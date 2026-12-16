
import type { PlayersState } from '../_lib/usePlayersAdmin'

export function PlayersHero({ pa }: { pa: PlayersState }) {
  const { roNew, openNew } = pa
  return (
      <div className="ap-hero">
        <div className="container">
          <div className="ap-hero-inner">
            <div>
              <div className="ap-eyebrow">Admin</div>
              <div className="ap-title">Players</div>
            </div>
            <button className="btn btn-primary" onClick={openNew} {...roNew}>+ Add Player</button>
          </div>
        </div>
      </div>
  )
}
