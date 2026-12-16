# Deployment Guide

Each club is its own deployment: **one Supabase project + one Vercel project**, described by a manifest in
`fleet/clubs/<slug>.json`. There is no shared control plane; the manifests are the fleet list.

## Prerequisites

- Node.js 22+
- [Supabase CLI](https://supabase.com/docs/guides/cli) 3.4.0 and [Vercel CLI](https://vercel.com/docs/cli)
- A Supabase organisation and access token (`SUPABASE_ACCESS_TOKEN`), a Vercel team and token (`VERCEL_TOKEN`)

> **Never run `supabase db reset --linked` or `supabase db push --include-seed` against a real project.**
> `db reset --linked` wipes the hosted database. The seed creates confirmed users `admin@local.test` …
> `guardian@local.test` with the public password `Password123!`, and `admin@local.test` holds `admin`. The only
> hosted project that may carry the seed is a **demo** deployment (below), whose logins are public on purpose.

## 0. One-time operator setup (Vercel + GitHub)

Done once for the whole fleet, not per club.

1. **Vercel scope.** All club projects live in one Vercel team (Hobby is fine for trials; Hobby is non-commercial,
   so upgrade the same team to Pro before the first paying club — nothing else changes). Its id (`team_…`, from
   `vercel teams ls` or Team Settings → General) goes in every manifest as `"vercel": { "teamId": … }` and in the
   fleet secret `VERCEL_ORG_ID`.
2. **Token.** Vercel → Account Settings → Tokens: a token scoped to that team, stored as `VERCEL_TOKEN`.
3. **No git-linked projects.** Club projects are created without a git link and deployed by the fleet workflow
   (Vercel CLI + token from GitHub Actions), so the repo may be private on any Vercel plan. `vercel.json` sets
   `git.deploymentEnabled: false`, so a stray git-linked project builds nothing.
4. **Region.** `vercel.json` pins functions to `lhr1` (London), next to the clubs' Supabase region `eu-west-2`:
   every page makes several database round trips. A club in another Supabase region needs this revisited.
5. **GitHub environment `fleet`** (Settings → Environments), deployments from `main` only, with yourself as required
   reviewer. Secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and per club `SUPABASE_DB_URL_<SLUG>` (the pooler connection
   string); plus `BACKUP_AGE_RECIPIENT` for backups.

**Hostnames.** A club is served on its manifest `domain`, else `cc-<slug>.vercel.app`. `*.vercel.app` names are
global and first come, first served, so provisioning attaches the hostname explicitly and stops if another account
holds it; then set `domain` to a free `<name>.vercel.app` (or the club's real domain) and re-run. Changing a club's
hostname means re-running provisioning, which also moves the Supabase auth site URL and redirect allow-list.

## 1. Provision a club (automated)

Copy `fleet/example-club.json` to `fleet/clubs/<slug>.json` and fill it in (name, short name, order prefix, first
admin email, rollout stage `canary` | `general`, plan and module bundle, Supabase org + region, optional custom domain,
colours, operator contact, email sender).

```bash
npm run provision -- fleet/clubs/<slug>.json          # dry run: prints the plan, no network calls
PROVISION_CONFIRM=<slug> SUPABASE_ACCESS_TOKEN=… VERCEL_TOKEN=… [RESEND_API_KEY_<SLUG>=…] [SENTRY_DSN=…] \
  npm run provision -- fleet/clubs/<slug>.json --apply
```

The steps, each idempotent (re-running resumes after a failure):

1. Supabase project `cc-<slug>` — found, or created with a generated database password. **The password is printed
   once and never written to disk:** store it as `SUPABASE_DB_PASSWORD_<SLUG>` (needed to re-run) and save the
   pooler connection string as the fleet secret `SUPABASE_DB_URL_<SLUG>`.
2. Wait for the project to be healthy; read the URL and keys (memory only).
3. Auth settings derived from `supabase/config.jsonc` (email confirmation, password rules, MFA, token rotation),
   site URL and redirect allow-list for the club's domain, and the auth email sender: the manifest's `smtp` block
   (password from `SMTP_PASS_<SLUG>`), or, with only an `email` block, Resend's SMTP relay with `RESEND_API_KEY_<SLUG>`.
   The auth email templates (`supabase/templates/`, e.g. the invite link to `/auth/confirm?token_hash=…`) go with the
   SMTP settings: hosted projects refuse custom templates on Supabase's default mailer. **A real club needs SMTP:**
   without it the admin invite link cannot be completed (and the default mailer sends about 2 emails an hour).
4. `supabase link` + `supabase db push` (migrations only — never the seed).
5. First admin: found, or invited by email (they set a password from the link).
6. `private.bootstrap_club`: club settings, the admin role, plan/features (`billing_status` `trial`).
   With an `email` block (`{"from": "Club Name <noreply@club-domain>"}`; verify the domain in Resend first),
   `private.configure_email` turns on transactional email; the Resend key goes into the project's Vault.
7. Vercel project `cc-<slug>` (Next.js, **no git link** — deploys go through the fleet rollout) and its env vars.
8. Custom domain attached, with a DNS hint while it is not pointed at Vercel.

Then deploy it for the first time: `npm run fleet -- deploy --club <slug> --apply` (with `VERCEL_TOKEN` and
`VERCEL_ORG_ID`), or run the **Fleet rollout** workflow. Open `/admin/setup` as the new admin: the checklist shows
what is left (logo, contact email, staff, bank details, season, players, fixture, availability).

## 2. Roll out updates across the fleet

Pushing to `main` deploys nothing to the fleet. `main` is protected: changes land through pull requests that pass the `Unit tests`, `Lint and typecheck`, `Integration tests`, `E2E tests (Chromium)` and `db` checks, with no force pushes or deletion. Migrations and app builds roll out with
`.github/workflows/fleet-rollout.yml` (manual; dry run unless **apply** is ticked; secrets in the `fleet`
environment — add required reviewers there):

- **canary** clubs first, then **general** clubs only if every canary club succeeded;
- per club: `supabase db push --yes --remote=$SUPABASE_DB_URL_<SLUG>` (CLI 3.x refuses hosted changes from a non-interactive run without `--yes`; the workflow's apply box is the consent), then `vercel link/pull/build` and
  `vercel deploy --prebuilt --prod`;
- the run halts on the first failure; later clubs are untouched.

Locally the same runner prints its plan: `npm run fleet -- [migrate|deploy|all] [--stage canary|general|all]
[--club <slug>]` (add `--apply` to execute).

Migrations must stay backward compatible with the previous app build for the length of a rollout (expand first,
contract in a later release), because each club is migrated before its new build is live.

## 3. Demo deployment

A demo is a club manifest with `"demo": true`. Provisioning additionally sets `club_entitlements.is_demo` and
`DEPLOYMENT_KIND=demo` (the app shows a demo banner with the persona logins and turns off account invites/deletes).

`.github/workflows/demo-reset.yml` runs nightly (02:00 UTC) in the `demo` environment with secret `DEMO_DB_URL` (optionally `DEMO_SUPABASE_URL` + `DEMO_SERVICE_ROLE_KEY`, so the reset also empties the `gallery` and `payment-proofs` storage buckets):
`scripts/reset-demo.mjs` refuses without `DEPLOYMENT_KIND=demo`, and `private.reset_demo()` refuses unless
`is_demo` is set. It wipes club data and auth users, then applies `supabase/seed.sql` and
`supabase/demo/after-seed.sql` (Riverside branding). Run the first reset by hand after provisioning
(`DEPLOYMENT_KIND=demo DEMO_DB_URL=… node scripts/reset-demo.mjs --apply`; needs `psql`). Walkthrough:
[docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## 4. Backups and restore

Nightly encrypted logical backups of every club run in `.github/workflows/backup.yml` (secrets in the `fleet`
environment: `SUPABASE_DB_URL_<SLUG>` and the operator's age public key `BACKUP_AGE_RECIPIENT`); also turn on PITR
per club project. Restores: [docs/RESTORE_RUNBOOK.md](docs/RESTORE_RUNBOOK.md).

### Uptime

`.github/workflows/uptime.yml` runs every 15 minutes (no secrets): `scripts/uptime.mjs` requests
`https://<club host>/api/health` for every `fleet/clubs/*.json` (the club's `domain`, else `cc-<slug>.vercel.app`),
retries a failure once, and fails the run with a per-club UP/DOWN summary, so GitHub emails the repo's watchers
(Settings > Notifications > Actions > failed workflows only). `GET /api/health` returns 200 `{status:"ok"}` after an
anonymous read of `club_settings`, or 503 when the database is unreachable (5s timeout); never cached, no data.
Try one club: `node scripts/uptime.mjs --club <slug>`.

## 5. Manual provisioning (fallback)

1. **Project** — create it in the Supabase dashboard; note the ref, URL, anon and service-role keys.
2. **Migrations** — `supabase link --project-ref <ref>` then `supabase db push` (never the SQL Editor).
3. **Auth settings** — hosted auth settings are not migrations; they must match `supabase/config.jsonc`:
   `supabase config diff`, then `supabase config push`, and set the site URL / redirect URLs for the club's domain.
4. **First admin and club** — invite the admin (Dashboard → Authentication → Users → Invite), then as the service
   role run `select private.bootstrap_club('<settings json>', '<admin user id>');`. `settings` is strict: every key
   must be a `club_settings` column with the right JSON type, otherwise `INVALID_INPUT`. Plan and features go in an
   optional `"entitlements"` key, e.g.
   `{"name":"Your Club","short_name":"YCC","order_ref_prefix":"YCC","require_admin_mfa":true,"entitlements":{"plan":"standard","features":{"shop":true,"memberships":true,"juniors":true,"team_management":true,"media":true,"analytics":false,"professional_scoring":false},"billing_status":"trial","trial_ends_at":"2027-01-31T00:00:00Z"}}`.
   Unknown feature names are refused. Later roles: an admin runs `select public.grant_role('<uuid>', 'coach');`
   or uses **Admin → Users**.
5. **Vercel** — create the project, set the environment variables below, `vercel deploy --prod`.

## Environment variables

| Variable | Where | Description |
|----------|-------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | all | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | all | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | production | Service-role key — server only (`lib/supabase/admin.ts`); CI checks it never reaches client bundles |
| `NEXT_PUBLIC_SITE_URL` | all | The club's public URL (invite and password-reset links) |
| `NEXT_PUBLIC_CLUB_SLUG` | all | The manifest slug; tags Sentry events |
| `NEXT_PUBLIC_OPERATOR_CONTACT_EMAIL` | optional | Shown to club admins when a plan feature is off |
| `NEXT_PUBLIC_SENTRY_DSN` | optional | Sentry error tracking (off without it); `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` defaults to 0 |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | optional, build only | All three set: `next build` uploads source maps to Sentry (`withSentryConfig` in `next.config.js`) and deletes them from the output so browsers never get them. Any missing: build unchanged. Never `NEXT_PUBLIC_` |
| `CSP_REPORT_ONLY` | optional | `1` sends the Content-Security-Policy report-only (provisioning sets it for a new club's first rollout; remove once the browser console shows no reports) |
| `DEPLOYMENT_KIND` | demo only | `demo` |

Scheduled work (email dispatch, reminders, membership expiry, billing suspension, lock reaper, retention) runs in
pg_cron inside each database; there are no Vercel crons or edge functions.

## Transactional email

Notifications, order confirmations (with EFT details) and guest order updates are queued in `private.outbox` and sent
every minute through Resend (pg_net). Email is off until configured; to set it up or rotate the key on an existing
club, as the database owner (Dashboard → SQL editor):

```sql
select private.configure_email('resend', 'Club Name <noreply@club-domain>', '<resend api key>', 'https://club-domain');
select private.disable_email();  -- turn it off again
```

Club admins see delivery status and failed emails (with **Retry**) under **Admin → Settings → Email delivery**.
Members turn notification emails off on `/notifications`; order emails are always sent.

## Payments (EFT, no gateway)

Orders are paid by EFT; there is no payment-gateway integration yet. Buyers can upload proof of payment (PDF, JPEG or
PNG, 5 MB) from their order page (signed-in members) or their order link (guests) into the private `payment-proofs`
bucket (created by migration `20261205000100_payments`; nothing to configure). Only the buyer and shop/admin staff can
read a file (signed links that expire after 5 minutes), and shop/admin are notified (in-app and email). Shop staff
mark an order paid under **Admin -> Orders** with the amount received, date, method and bank reference (a different
amount needs a note), and the buyer is emailed a receipt through the outbox. **Reconciliation** on the same page lists
payments by payment date with totals and orders unpaid for N days; **Export payments CSV** is the same list.

## Changing a club's plan

A client's manifest (`fleet/clubs/<slug>.json`) is the record of what they have. Under `entitlements`, name a `bundle`
and, if needed, override single modules under `features`:

| Bundle | Modules |
|---|---|
| `store` | `shop`, `memberships` |
| `scoring` | none: matches, live scoring and stats are part of every client |
| `school` | `team_management` (availability and selection), `juniors`, `media` (news and gallery) |
| `club` | `school` + `memberships`, `shop` |
| `club_pro` | `club` + `professional_scoring`, `analytics` |

Matches, live scoring and stats cannot be switched off yet, so a `store` client still shows them. Without a bundle, state every
module under `features`.

To change a live client, edit the manifest and run:

```bash
SUPABASE_ACCESS_TOKEN=… npm run fleet:modules -- fleet/clubs/<slug>.json          # shows the difference, changes nothing
PROVISION_CONFIRM=<slug> SUPABASE_ACCESS_TOKEN=… npm run fleet:modules -- fleet/clubs/<slug>.json --apply
```

Always run it without `--apply` first. If it lists a change you did not intend, the manifest is out of date: correct the
manifest, not the client.

Only the modules are written: plan and billing status live in the same `club_entitlements` row (writable by the service role
only; club admins see them under **Admin → Settings → Plan**) and are changed in SQL. A change takes effect on the next page
load. The command stops if the client is missing a migration. When deploying by hand, apply the migrations before the app: a new
app reads a missing module as off.

Switching a module off hides its menu links and closes its pages (staff see
that it isn't on the plan, everyone else gets "not found"), refuses new work and stops its reminder and expiry emails. Nothing is
deleted: switching it back on restores everything. `shop` is kit and `memberships` is fees: with only one on, the same page
sells just that. With either off, orders already placed can still be paid, fulfilled,
cancelled or refunded under **Admin -> Orders**. Switching `juniors` off also closes the safeguarding register, so leave it
on for any club that coaches children.

`billing_status = 'past_due'` requires `grace_ends_at`; after it the `billing-suspend-after-grace` job suspends
the club (read-only).

## Troubleshooting

**Session lost on refresh** — `proxy.ts` must pass Supabase's cookie options unchanged (no forced `httpOnly`); the
browser client reads the auth cookies.

**Blank page or blocked requests after deploy** — check the browser console for Content-Security-Policy reports.
Set `CSP_REPORT_ONLY=1` to stop blocking while you fix the policy in `lib/security/csp.ts`.

**`/live` not showing an in-progress match** — check `matches.status` (`in_progress` / `innings_break`), that the
scorer has the `scorer` capability (`select public.my_capabilities()`) and holds the scoring lock.

**RLS blocking reads** — `select * from pg_policies where tablename = '<table>';`. Anonymous pages must use the
`public_*` views for anything about players, and list columns explicitly on `club_settings`, `innings` and
`ball_events`.
