import { expect } from '@playwright/test'
import { localStack } from './env'

type Summary = { ID: string; Subject: string; Created: string }

async function api<T>(path: string): Promise<T> {
  const res = await fetch(`${localStack().mailpitUrl}/api/v1${path}`)
  if (!res.ok) throw new Error(`Mailpit ${path}: ${res.status}`)
  return (await res.json()) as T
}

/** Unique address per run so repeated runs never collide with earlier sign-ups or mail. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.local.test`
}

/**
 * Waits for the newest mail to `to` (Mailpit, the local stack's mail catcher) whose subject matches, and returns
 * the first link in it that goes through Supabase Auth's /verify endpoint.
 */
export async function latestAuthLink(to: string, subject: RegExp): Promise<string> {
  let link = ''
  await expect
    .poll(
      async () => {
        const { messages } = await api<{ messages: Summary[] }>(`/search?query=${encodeURIComponent(`to:"${to}"`)}`)
        const hit = messages.find((m) => subject.test(m.Subject))
        if (!hit) return ''
        const msg = await api<{ HTML: string; Text: string }>(`/message/${hit.ID}`)
        const body = `${msg.HTML}\n${msg.Text}`
        const m = body.match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/)
        link = m ? m[0].replace(/&amp;/g, '&') : ''
        return link
      },
      { message: `auth email to ${to} (${subject})`, timeout: 30_000, intervals: [500, 1000, 2000] },
    )
    .not.toBe('')
  return link
}

/**
 * Waits for the newest mail to `to` whose subject matches and returns its plain-text body. Transactional email is
 * sent by the database's email-dispatch cron (every minute), so allow a little over a minute.
 */
export async function latestMailText(to: string, subject: RegExp, timeout = 90_000): Promise<string> {
  let text = ''
  await expect
    .poll(
      async () => {
        const { messages } = await api<{ messages: Summary[] }>(`/search?query=${encodeURIComponent(`to:"${to}"`)}`)
        const hit = messages.find((m) => subject.test(m.Subject))
        if (!hit) return ''
        text = (await api<{ Text: string }>(`/message/${hit.ID}`)).Text
        return text
      },
      { message: `email to ${to} (${subject})`, timeout, intervals: [2000, 5000] },
    )
    .not.toBe('')
  return text
}

/** Waits for the newest mail to `to` whose subject matches and returns the first link to the app's `path`. */
export async function latestAppLink(to: string, subject: RegExp, path: string): Promise<string> {
  let link = ''
  await expect
    .poll(
      async () => {
        const { messages } = await api<{ messages: Summary[] }>(`/search?query=${encodeURIComponent(`to:"${to}"`)}`)
        const hit = messages.find((m) => subject.test(m.Subject))
        if (!hit) return ''
        const msg = await api<{ HTML: string; Text: string }>(`/message/${hit.ID}`)
        const re = new RegExp(`https?://[^\\s"'<>]+${path.replace(/[/?]/g, (c) => `\\${c}`)}[^\\s"'<>]*`)
        const m = `${msg.HTML}\n${msg.Text}`.match(re)
        link = m ? m[0].replace(/&amp;/g, '&') : ''
        return link
      },
      { message: `email to ${to} (${subject}) linking to ${path}`, timeout: 30_000, intervals: [500, 1000, 2000] },
    )
    .not.toBe('')
  return link
}
