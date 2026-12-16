
import type { PlayersState } from '../_lib/usePlayersAdmin'
import { useWords } from '@/components/layout/SessionProvider'

export function PlayersHero({ pa }: { pa: PlayersState }) {
  const w = useWords()
  const { roNew, openNew } = pa
  return (
      <div className="ap-hero">
        <div className="container">
          <div className="ap-hero-inner">
            <div>
              <div className="ap-eyebrow">Admin</div>
              <div className="ap-title">{w.People}</div>
            </div>
            <button className="btn btn-primary" onClick={openNew} {...roNew}>+ Add {w.Person}</button>
          </div>
        </div>
      </div>
  )
}
