import type { PlayerStatus } from '@/lib/db/people'
import type { Player } from '@/lib/db/people'


export const BATTING_STYLES = ['Right-hand bat', 'Left-hand bat']
export const BOWLING_STYLES = [
  'Right-arm fast', 'Right-arm fast-medium', 'Right-arm medium',
  'Right-arm medium-fast', 'Right-arm off break', 'Right-arm leg break',
  'Left-arm fast', 'Left-arm fast-medium', 'Left-arm medium',
  'Left-arm orthodox', 'Left-arm unorthodox',
]

export type Tab = Extract<PlayerStatus, 'active' | 'pending'>

export function getInitials(p: Player) {
  return ((p.first_name[0] ?? '') + (p.last_name[0] ?? '')).toUpperCase()
}
