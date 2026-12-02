// Shared types for stats pages and chart components, aligned to the generated view types.
import type { Database } from '@/lib/database.types'

type Views = Database['public']['Views']

/** One row of `season_batting_stats` (a player's season line per team category). */
export type SeasonBatting = Views['season_batting_stats']['Row'] & { seasons?: { name: string } | null }

/** One innings line from `batting_scorecard`; `match_date` is joined in by the caller when available. */
export type BattingInning = Pick<Views['batting_scorecard']['Row'],
  'runs' | 'balls_faced' | 'fours' | 'sixes' | 'strike_rate' | 'dismissal_type' | 'actual_batting_position' | 'opposition_name' | 'match_id'
> & { match_date?: string | null }
