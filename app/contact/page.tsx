import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'
import ContactView from './ContactView'

export default async function ContactPage() {
  const db = await createServerDb()
  const settings = await getClubSettings(db).catch(() => null)
  const raw = settings?.social_links
  const links = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].startsWith('https://'))
    : []
  return <ContactView email={settings?.contact_email ?? null} address={settings?.address ?? null} socialLinks={links} />
}
