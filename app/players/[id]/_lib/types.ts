export interface PlayerInfo {
  id: string
  display_name: string
  nickname: string | null
  batting_style: string | null
  bowling_style: string | null
  is_active: boolean
}

export interface CareerBatting {
  player_id: string
  player_name: string
  matches: number
  innings: number
  not_outs: number
  total_runs: number
  highest_score: number | null
  fifties: number
  hundreds: number
  ducks: number
  fours: number
  sixes: number
  balls_faced: number
  dismissals: number
  average: number | null
  strike_rate: number | null
}

export interface CareerBowling {
  player_id: string
  player_name: string
  matches: number
  legal_balls: number
  runs_conceded: number
  wickets: number
  maidens: number
  best_bowling_wickets: number | null
  best_bowling_runs: number | null
  wides: number
  no_balls: number
  boundaries: number
  economy: number | null
}

export interface CareerFielding {
  player_id: string
  player_name: string
  matches: number
  catches: number
  caught_bowled: number
  stumpings: number
  run_outs: number
  total_dismissals: number
}

export interface SeasonBowling extends CareerBowling {
  season_id: string
  seasons: { name: string } | null
}

export interface SeasonFielding extends CareerFielding {
  season_id: string
  seasons: { name: string } | null
}

export interface BowlingInning {
  legal_balls: number | null
  runs_conceded: number | null
  wickets: number | null
  wides: number | null
  no_balls: number | null
  maidens: number | null
  economy: number | null
  opposition_name: string | null
  match_id: string | null
  match_date?: string | null
}

export type ProfileTab = 'overview' | 'batting' | 'bowling' | 'fielding' | 'matchups' | 'advanced'
