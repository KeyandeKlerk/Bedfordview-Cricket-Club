#!/usr/bin/env node
// Regenerates supabase/tests/database/041_laws_matrix.test.sql from supabase/tests/fixtures/laws_dismissals.json.
// Run after changing the Laws table; lib/cricket/__tests__/laws-matrix.test.ts fails while the file is stale.
import { writeFileSync } from 'node:fs'
import { SQL_PATH, renderSql } from './lib/laws-matrix.mjs'

writeFileSync(SQL_PATH, renderSql())
console.log(`wrote ${SQL_PATH}`)
