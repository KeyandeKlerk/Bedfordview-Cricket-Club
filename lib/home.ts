// Home page (redesign §5.1): pure helpers, unit-tested.
import { matchOutcome } from '@/lib/matches-list'

type Result = Parameters<typeof matchOutcome>[0]

/**
 * The season so far from the structured results: played, won, lost, and the win rate over the matches that had a
 * result (no result and abandoned do not count against it). Null rate when nothing was decided yet.
 */
export function seasonRecord(results: Result[]): { played: number; won: number; lost: number; winRate: number | null } {
  let won = 0, lost = 0, decided = 0
  for (const r of results) {
    const word = matchOutcome(r)?.word
    if (!word || word === 'No result' || word === 'Abandoned') continue
    decided++
    if (word === 'Won') won++
    else if (word === 'Lost') lost++
  }
  return { played: results.length, won, lost, winRate: decided ? Math.round((won / decided) * 100) : null }
}

/** The lowest price among the membership products, or null with none on sale. */
export function lowestPrice(products: { price_cents: number }[]): number | null {
  return products.length ? Math.min(...products.map((p) => p.price_cents)) : null
}
