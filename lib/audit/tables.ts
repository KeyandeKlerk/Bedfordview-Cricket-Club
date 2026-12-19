import type { Database } from '@/lib/database.types'

type PublicTable = keyof Database['public']['Tables']

/**
 * Every public table is audited (migration 000900 attaches the trigger to all of them). This record is keyed on the
 * generated table names, so adding a table without listing it here fails `tsc` once `npm run db:types` is re-run.
 * `true` = offered in the audit page's table filter.
 */
const AUDITED: Record<PublicTable, true> = {
  articles: true, availability_windows: true, ball_events: true, club_entitlements: true, club_settings: true,
  competitions: true, consents: true, enquiries: true, gallery_albums: true, gallery_photo_players: true, gallery_photos: true,
  grounds: true, guardian_invites: true, innings: true, match_players: true,
  matches: true, memberships: true, notification_settings: true, notifications: true, opponents: true, opposition_players: true,
  order_items: true, orders: true, penalty_awards: true, player_availability: true, player_claim_invites: true,
  player_claims: true, player_guardians: true, player_private: true, players: true, products: true,
  safeguarding_checks: true, seasons: true, selections: true, team_competitions: true, team_players: true, team_staff: true, teams: true, user_roles: true,
}

export const AUDITED_TABLES = Object.keys(AUDITED).sort() as PublicTable[]
