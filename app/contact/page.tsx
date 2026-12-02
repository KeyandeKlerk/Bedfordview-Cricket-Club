import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'
import ContactView from './ContactView'

export default async function ContactPage() {
  const db = await createServerDb()
  const settings = await getClubSettings(db).catch(() => null)
  return <ContactView email={settings?.contact_email ?? null} />
}
