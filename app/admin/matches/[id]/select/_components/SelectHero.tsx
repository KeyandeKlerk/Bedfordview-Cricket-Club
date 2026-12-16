import { ageLimit } from '@/lib/cricket/match-label'
import Link from 'next/link'
import { formatDate } from '../_lib/types'
import type { SelectState } from '../_lib/useSelectXI'

export function SelectHero({ s }: { s: SelectState }) {
  const { match, category, backHref } = s
  return (
    <div className="sx-hero">
      <div className="container" style={{ position: 'relative', zIndex: 1 }}>
        <Link href={backHref} className="sx-back">
          ← {match?.availability_window_id ? 'Availability' : 'Matches'}
        </Link>
        <div className="sx-eyebrow">Team Selection</div>
        <div className="sx-title">Select XI</div>
        {match && (
          <div className="sx-subtitle">
            vs {match.opponent?.canonical_name ?? '—'}
            {category && (
              <span className={`badge ${category === 'JUNIOR' ? 'badge-gold' : 'badge-blue'}`}>
                {category}{ageLimit(match) ? ` · ${ageLimit(match)}` : ''}
              </span>
            )}
            <span style={{ opacity: 0.5 }}>·</span>
            {formatDate(match.match_date)}
          </div>
        )}
      </div>
    </div>
  )
}
