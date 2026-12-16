import type { AvailabilityWindow as WindowRow, WindowMatch } from '@/lib/db/availability'

export type Match = WindowMatch

export type AvailabilityWindow = WindowRow & { season: { name: string } | null }

export const EMPTY_FORM = {
  title: '',
  season_id: '',
  starts_on: '',
  ends_on: '',
  deadline: '',
  /** null = everyone. */
  team_ids: null as string[] | null,
}
