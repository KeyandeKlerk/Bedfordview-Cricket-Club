// Lint fixture: importing the service-role client outside lib/db/admin must fail no-restricted-imports.
import { createAdminDb } from '@/lib/supabase/admin'

export const fixture = createAdminDb
