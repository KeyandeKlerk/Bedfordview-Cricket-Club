import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** What a run created, so `--cleanup` can remove it after a crash. Ids only: never a key. */
export type RunFile = {
  ref: string
  startedAt: string
  /** The process running it, so a second run on the same club can refuse to start. */
  pid?: number
  teamId?: string
  opponentId?: string
  playerIds: string[]
  matchIds: string[]
  userIds: string[]
}

const DIR = '.loadtest'
const path = (ref: string, dir: string) => join(dir, `${ref}.json`)

export const emptyRunFile = (ref: string): RunFile => ({ ref, startedAt: new Date().toISOString(), pid: process.pid, playerIds: [], matchIds: [], userIds: [] })

/** Is another live process running a load test on this club (its run file names a process that still exists)? */
export function otherRunAlive(f: RunFile | null): boolean {
  if (!f?.pid || f.pid === process.pid) return false
  try { process.kill(f.pid, 0); return true } catch { return false }
}

export function readRunFile(ref: string, dir = DIR): RunFile | null {
  const p = path(ref, dir)
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as RunFile) : null
}

export function writeRunFile(f: RunFile, dir = DIR): void {
  const text = JSON.stringify(f, null, 2)
  if (/eyJ|sb_secret_|sb_publishable_/.test(text)) throw new Error('Refusing to write something that looks like a key to the run file.')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path(f.ref, dir), text)
}

export function removeRunFile(ref: string, dir = DIR): void {
  rmSync(path(ref, dir), { force: true })
}
