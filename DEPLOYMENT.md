# Deployment Guide

This guide covers provisioning a new BCC SaaS tenant.

## Prerequisites

- Node.js 18+
- [Supabase CLI](https://supabase.com/docs/guides/cli) — `npm install -g supabase`
- [Vercel CLI](https://vercel.com/docs/cli) — `npm install -g vercel`
- Access to a Supabase organisation

## Automated Provisioning

Run the interactive script:

```bash
bash scripts/provision-tenant.sh
```

The script guides you through creating a Supabase project, running migrations, and deploying to Vercel.

## Manual Provisioning

### 1. Create Supabase project

Go to [supabase.com](https://supabase.com) → New project. Note the project ref, URL, anon key, and service role key.

### 2. Apply migrations

> The app has not yet been migrated to the new database schema (P2); a deployment will not work end-to-end until then. Automated provisioning is also P3 work, so `scripts/provision-tenant.sh` is out of date.

Link the CLI to the project and push the migrations (never use the SQL Editor):

```bash
supabase link --project-ref <ref>
supabase db push
```

Locally: `npm run db:start`, then `npm run db:reset` (migrations plus the dev-only `supabase/seed.sql`).

### 3. Configure the club

`supabase/seed.sql` is never applied to a real project. Club settings and the first admin are set by the service-role-only function `private.bootstrap_club(settings jsonb, admin_user_id uuid)` (for example `{"name":"Your Club","short_name":"YCC","order_ref_prefix":"YCC"}`). Plan, features and billing status live in `club_entitlements`, writable by `service_role` only.

### 4. Create the first admin user

In the Supabase Dashboard → Authentication → Users → Invite user, then pass that user's id to `bootstrap_club` (above), which grants the `admin` role. Later roles are granted by an admin with `select public.grant_role('<auth-user-uuid>', 'coach');` (capabilities: `admin`, `coach`, `scorer`, `shop`).

### 5. Deploy to Vercel

```bash
vercel deploy --prod
```

Set these environment variables when prompted:

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-only) |
| `NEXT_PUBLIC_SITE_URL` | Your deployed app URL |
| `CRON_SECRET` | Shared secret for the `reset-demo` Vercel cron (demo instances only). Edge functions are retired; scheduled work runs in pg_cron. |

### 6. Verify deployment

1. Open the app URL — club name should appear in the header
2. Log in with the admin account
3. Navigate to `/admin/setup` — setup checklist should show 0/5 steps complete
4. Follow the checklist to finish configuration

## Demo Instance Reset

The demo instance resets nightly via a Vercel cron at 02:00 UTC (`/api/cron/reset-demo`). The cron **wipes** all data; re-seeding requires a separate step.

**Recommended setup:** Create a GitHub Actions workflow that runs after the cron fires:

```yaml
# .github/workflows/reseed-demo.yml
name: Reseed Demo
on:
  schedule:
    - cron: '15 2 * * *'  # 15 min after wipe
jobs:
  reseed:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '18'
      - run: npm ci
      - run: npx tsx scripts/seed-demo.ts
        env:
          NEXT_PUBLIC_SUPABASE_URL: ${{ secrets.DEMO_SUPABASE_URL }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.DEMO_SERVICE_ROLE_KEY }}
```

## Changing a tenant's plan

Plan and feature flags are in `club_entitlements` and are changed by the operator with the service role (club admins can read but not write them). Provisioning and fleet rollout automation is P3.

## Troubleshooting

**Auth cookies not working / session lost on refresh**
Check that `middleware.ts` is not overriding Supabase cookie options with `httpOnly: true`. The browser Supabase client must be able to read auth cookies.

**`/live` not showing in-progress match**
Live state comes from the `live_match_state` view (app rebuild is P2). Check that the scorer has the `scorer` capability (`select public.my_capabilities()`), holds the scoring lock, and `matches.status = 'in_progress'`.

**RLS blocking data reads**
Inspect policies with `select * from pg_policies where tablename = '<table>';`. Anonymous readers must use the `public_*` views for anything touching players.
