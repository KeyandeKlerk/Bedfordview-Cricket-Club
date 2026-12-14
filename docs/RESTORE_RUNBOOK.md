# Backup and restore runbook (P3-8)

Each club is one Supabase project. There are two layers of backup:

| Layer | What | Recovery point | Where |
|-------|------|----------------|-------|
| Supabase daily backups / **PITR** | Whole database, in place | daily, or minutes with the PITR add-on (Pro plan) | Supabase dashboard → Database → Backups |
| **Nightly logical backup** (`.github/workflows/backup.yml`) | roles, schema, data and migration history per club, encrypted with age | 24 hours | Workflow artifacts, kept 35 days (copy monthly ones to operator storage) |

Use PITR when the project still exists and you need to undo something (bad import, accidental deletes). Use the
logical backup when the project is gone, unusable, or you need the data somewhere else.

## Keys and secrets

- Generate the operator key pair once: `age-keygen -o operator-backup.key`. Put the **public** key (`age1…`) in the
  `fleet` environment as `BACKUP_AGE_RECIPIENT`. Keep the private key file offline (password manager plus an offline
  copy). Without it no backup can be read; never upload it to GitHub.
- `SUPABASE_DB_URL_<SLUG>` (session pooler URL) per club, already used by the fleet rollout.
- Without `BACKUP_AGE_RECIPIENT` the nightly job only prints its plan.

Run a backup by hand: `node scripts/backup.mjs [--club <slug>]` (dry run) or with `--apply` (needs the Supabase CLI
and `age`).

## A. Undo a mistake in a live project (PITR)

1. Note the time just before the mistake (UTC).
2. Dashboard → Database → Backups → Point in time → restore to that time. The project is unavailable while it
   restores, and everything after that time is lost: tell the club admin first.
3. Smoke test (section D).

## B. Restore into a new project (logical backup)

1. **Pick the backup.** Actions → Backups → the run for the date you want → download `club-backups-<run>` and unzip
   it to get `<slug>-<timestamp>.tar.gz.age`.
2. **Create an empty project** for the club, stopping provisioning after the auth settings (if the old project
   still exists under `cc-<slug>`, give the manifest a temporary new slug or delete the old project first):

   ```bash
   PROVISION_CONFIRM=<slug> SUPABASE_ACCESS_TOKEN=… VERCEL_TOKEN=… \
     npm run provision -- fleet/clubs/<slug>.json --apply --until supabase.auth
   ```

   Do **not** run migrations, the bootstrap or the seed: the restore brings the schema and data.
3. **Restore** (needs `psql` and `age`):

   ```bash
   RESTORE_DB_URL='<new project session pooler URL>' RESTORE_CONFIRM=<slug> \
     node scripts/restore-club.mjs <slug> <slug>-<timestamp>.tar.gz.age --identity operator-backup.key --apply
   ```

   This decrypts and unpacks into a temp folder, then:
   - restores roles, schema and data in **one transaction** with triggers off (restored rows are not audited twice);
   - restores the migration history, so `supabase db push` later runs only newer migrations;
   - runs `supabase/restore/post-restore.sql`, which **re-creates the pg_cron jobs** (they are not in a logical
     dump) from the migration history, and prints the job list and row counts;
   - removes the plaintext.

   Check the printed counts (players, matches, ball events, orders, auth users, audit rows) against what you expect.
4. **Newer code?** `supabase migration list --db-url "$RESTORE_DB_URL"` shows every migration as applied. If the app
   is newer than the backup, `supabase db push --yes --remote="$RESTORE_DB_URL"`.
5. **Email.** Vault secrets are not in the dump, so transactional email is off until you run, as the database owner:
   `select private.configure_email('resend', 'Club <noreply@club-domain>', '<resend key>', 'https://club-domain');`
6. **Storage files.** Logos, product and article images live in Storage, not in the database dump. Copy them from
   the old project if it is reachable (`supabase storage cp -r ss:///<bucket> ./<bucket> --experimental`, then back
   up into the new project), or ask the club to re-upload. Update `club_settings.logo_url` / `favicon_url` if they
   pointed at the old project.
7. **Point the app at it.** Update the Vercel project's `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   and `SUPABASE_SERVICE_ROLE_KEY`, redeploy, and replace the fleet secret `SUPABASE_DB_URL_<SLUG>`.
   Passwords still work (their hashes are restored), but everyone has to sign in again (new project, new JWT keys).
8. Smoke test (section D).

## C. What a logical backup does not contain

- pg_cron jobs: re-created by `post-restore.sql`.
- Vault secrets (the email API key): step B5.
- Storage files: step B6.
- Auth settings (site URL, SMTP, MFA): set by provisioning (step B2).

## D. Smoke test after any restore

- `select jobname from cron.job order by 1;` lists `audit-retention`, `availability-deadline-reminders`,
  `billing-suspend-after-grace`, `email-dispatch`, `membership-expiry`, `membership-renewal-reminders`,
  `payment-proof-cleanup`, `rate-limit-cleanup`, `scoring-session-reaper`.
- Sign in as the club admin; open `/admin/setup`, `/admin/settings` (Email delivery shows **On** once B5 is done).
- Open `/results` and a scorecard; `/live` loads.
- Place and cancel a test order, or ask the shop admin to.

## E. Drill log

Run a drill each quarter and after any change to the backup scripts: back up, restore into a throwaway project,
smoke test, delete the throwaway project.

| Date | Where | Result |
|------|-------|--------|
| 2026-12-03 | Local: dump of the seeded local stack → a second, empty local Supabase stack (fresh auth/storage, no migrations) | Pass. Roles/schema/data restored in one transaction; history restored; 8 cron jobs re-created; counts matched (14 players, 2 matches, 40 balls, 6 auth users, 123 audit rows); admin signed in with the original password; `my_capabilities` and `public_players` answered; email correctly off until reconfigured. Found and fixed: `storage.vector_indexes` must also be excluded from the data dump. |
