
import type { PlayersState } from '../_lib/usePlayersAdmin'
import Link from 'next/link'
import { moduleOn } from '@/lib/modules'
import { useModules, useWords } from '@/components/layout/SessionProvider'

export function PlayersHero({ pa }: { pa: PlayersState }) {
  const w = useWords()
  const { roNew, openNew, canEditDob: isAdmin } = pa
  const juniorsOn = moduleOn(useModules(), 'juniors')
  return (
      <div className="ap-hero">
        <div className="container">
          <div className="ap-hero-inner">
            <div>
              <div className="ap-eyebrow">Admin</div>
              <div className="ap-title">{w.People}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isAdmin && juniorsOn && <Link href="/admin/players/guardians" className="btn btn-ghost">Guardian consent</Link>}
              {isAdmin && juniorsOn && <Link href="/admin/players/import" className="btn btn-ghost">Import</Link>}
              <button className="btn btn-primary" onClick={openNew} {...roNew}>+ Add {w.Person}</button>
            </div>
          </div>
        </div>
      </div>
  )
}
