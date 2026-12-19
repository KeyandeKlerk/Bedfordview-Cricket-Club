/** One stop flag for the whole run: setup, scorers and steps check it, so Ctrl-C unwinds before cleanup runs. */
let aborted = false

export class Aborted extends Error {
  constructor() { super('Stopped.') }
}

export const abortRun = () => { aborted = true }
export const isAborted = () => aborted
export function throwIfAborted(): void { if (aborted) throw new Aborted() }
