/** The second-innings chase summary, e.g. "Need 42 off 44 · target 129". */
export function chaseLine(args: {
  target: number | null
  runs: number
  legalBalls: number
  oversPerInnings: number | null
}): string | null {
  const { target, runs, legalBalls, oversPerInnings } = args
  if (target == null) return null
  const needed = target - runs
  if (needed <= 0) return 'Target reached'
  if (oversPerInnings == null) return `Need ${needed} · target ${target}`
  const ballsLeft = Math.max(0, oversPerInnings * 6 - legalBalls)
  return `Need ${needed} off ${ballsLeft} · target ${target}`
}
