# Cricket Club Web App

A full-featured, white-label cricket club management platform built with Next.js 16 and Supabase (club name, colours, contact and bank details come from `club_settings`). Covers live scoring, player stats, analytics, team selection, availability tracking, membership, shop, and notifications.

---

## Deploying

Each club is its own Supabase project + Vercel project, provisioned from a manifest in `fleet/clubs/` and updated
by a staged fleet rollout (canary clubs first). See [DEPLOYMENT.md](DEPLOYMENT.md).

> **Status:** database rebuilt in P1, app switched over in P2, SaaS layer (P3) built and dry-run tested. Open work:
> `docs/production-readiness.md`.

---

## Prerequisites

- Node.js 22+
- Docker + the Supabase CLI (`npx supabase`, CLI 3.4.0) for the local stack
- Supabase account (free at supabase.com)
- Vercel account (free at vercel.com)

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Start the local database

Migrations in `supabase/migrations/` are managed by the Supabase CLI — never paste them into the SQL Editor.

```bash
npm run db:start      # local Supabase (Docker); prints the API URL, keys and the Mailpit URL
npm run db:reset      # apply all migrations + dev seed (supabase/seed.sql; local only)
```

The seed creates a club, a season, players, a completed and an upcoming match, products and the personas
`admin@`, `coach@`, `scorer@`, `shop@`, `player@`, `guardian@` `local.test` (password `Password123!`).
Local sign-up confirmation and password-reset emails are caught by Mailpit (`npx supabase status`).

### 3. Environment variables

```bash
cp .env.local.example .env.local
```

Fill in from `npx supabase status` (locally) or your hosted project:
- `NEXT_PUBLIC_SUPABASE_URL` (API URL)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only)
- `NEXT_PUBLIC_SITE_URL` (`http://localhost:3000` locally)

### 4. Run locally

```bash
npm run dev
```

Open http://localhost:3000 and sign in as one of the seeded personas.

### 5. Roles and remote projects

Roles are independent capabilities (`admin`, `coach`, `scorer`, `shop`; admin implies all). On a new project the
first admin is set up by `private.bootstrap_club(settings, admin_user_id)` (service role); afterwards admins grant
roles in **Admin → Accounts** (or `select public.grant_role('<auth-user-uuid>', 'coach');`).

```bash
supabase link --project-ref <ref> && supabase db push   # apply migrations to a remote project
```

### 6. Deploy

See [DEPLOYMENT.md](DEPLOYMENT.md) (`npm run provision`, then the fleet rollout). Optional settings — CSP
report-only, operator contact, Sentry, demo — are listed in `.env.local.example`.

---

## What's built

### Scoring
- **Club mode** — streamlined ball-by-ball scoring, no extra input required
- **Professional mode** — post-ball annotation panel (wagon wheel, pitch map, shot type, bowling type, quality ratings)
- Offline scoring — balls queue in IndexedDB and replay through the idempotent `record_ball` RPC when back online
- Server-enforced scoring lock — one session scores at a time; others watch read-only; handover between scorers
- Free hit, DLS, penalty runs, no-ball/wide crossing logic, undo
- Pre-populated XI from coach selections

### Analytics
- **Match analytics** (`/analytics/match/[id]`) — run rate chart, fall of wickets, partnerships, required rate, phase breakdown (powerplay/middle/death)
- **Player stats** (`/stats/[id]`) — career batting/bowling/fielding, season-by-season tables, matchups, head-to-head, phase splits, scoring intent, dismissal analysis
- **Tier 2 professional charts** — wagon wheel scatter plot, pitch map heatmap, shot type breakdown, quality score panel (shown when professional data is present)
- Seven analytics SQL views: `batter_bowler_matchups`, `phase_batting_stats`, `phase_bowling_stats`, `partnership_stats`, `dismissal_analysis`, `scoring_intent`, `bowling_pair_stats`

### Club management
- Availability windows — collect player availability per weekend; a database trigger notifies all active players
- Coach XI selection — filter by competition category, override unavailable players, announce to squad
- Player confirmations — 1-tap accept/withdraw via `/selection/[matchId]`
- Notifications — real-time in-app feed with idempotency-keyed deduplication
- Membership purchase and order management
- Club shop with product management
- News articles
- Plans — features (professional scoring, analytics, shop, memberships, juniors, team management, news & gallery) switch on per club; admins see what their plan
  includes and how to add more, members never see plan language
- New-club setup checklist (`/admin/setup`) driven by real setup state

### Public pages
- Live scores (`/live`) — polls every 30s, follows innings breaks and chases
- Real-time scorecard (`/matches/[id]`) — Supabase Realtime + polling fallback
- Fixtures, results, full scorecards, squad, junior section equivalents
- Career stats tables and individual player profiles

---

## Commands

```bash
npm run dev                  # Dev server at http://localhost:3000
npm run build && npm start   # Production build + serve
npm run lint                 # ESLint
npx tsc --noEmit             # Typecheck
npm run check:bundle         # After a build: no service-role code or key in client bundles
```

### Tests

| Tier | Command | Needs |
|------|---------|-------|
| Unit (vitest) | `npx vitest run` (`npm test` = watch) | nothing |
| Integration (`lib/db` against the database) | `npm run db:reset && npm run test:integration` | local Supabase |
| E2E journeys (Playwright, no mocks) | `npm run db:reset && npx playwright test` | local Supabase + Chromium (`npx playwright install chromium`) |
| Database (pgTAP) | `npm run db:test && npm run db:reset` | local Supabase |

E2E starts the app on port 3100 (`next dev`; with `E2E_PROD=1` or in CI it serves `npm run build` output) and signs
in the seeded personas through the real login page. Only one `next dev` can run per checkout — if one is already
running, use `npm run build && E2E_PROD=1 npx playwright test`. CI (`.github/workflows/ci.yml`) runs unit, lint +
typecheck, integration and e2e (the last two against a fresh `supabase start` + `db reset`; the client-bundle check runs
after the e2e build); `db.yml` runs pgTAP,
schema lint and the types drift check.

---

## Key directories

```
app/
  admin/              ← Capability-gated admin sections, scorer
  analytics/          ← Match analytics + overview charts
  stats/[id]/         ← Individual player stats (5 tabs including Matchups + Advanced)
  (public)/           ← matches/[id] real-time scorecard, news, shop, membership
  dashboard/          ← Member hub, family (dependants), squad approvals
  live/               ← Live scores list
  results/[id]/       ← Full match scorecard
  junior/             ← redirects to the category-filtered public pages

components/
  scorer/             ← ScorerShell + all scoring sub-components
  scorer/professional/← Annotation panel, wagon wheel, pitch map, shot/bowling pickers
  analytics/charts/   ← SVG chart components (run rate, wagon wheel, heatmap, etc.)
  layout/             ← SessionProvider (session, club, read-only state), nav, notification bell

lib/
  cricket/            ← engine, validators, phases, types, commentary, DLS
  db/                 ← Typed data layer (the only place that queries Supabase), DbError + messages, session
  supabase/           ← browser / server / admin (service role) clients
  auth/               ← admin sections + guards, safe redirects, MFA helpers
  offline/queue.ts    ← IndexedDB ball queue replayed through record_ball
  stats/              ← Formatters and TypeScript types for stats views
  security/csp.ts     ← per-request nonce Content-Security-Policy (built in proxy.ts)
  observability/      ← Sentry options + PII scrubbing
  modules.ts          ← modules, labels, upgrade contact

scripts/
  provision-club.mjs  ← provision one club from fleet/clubs/<slug>.json (dry run by default)
  fleet.mjs           ← staged migrate + deploy across the fleet
  reset-demo.mjs      ← nightly demo reset (demo deployments only)

fleet/                ← club manifests (clubs/<slug>.json; example-club.json)
docs/legal/           ← legal outlines for attorney review

tests/
  integration/        ← lib/db against the local stack (vitest.integration.config.ts)
  e2e/                ← Playwright journeys (auth.setup.ts, anon/, <persona>/, helpers/)

supabase/
  migrations/         ← domain-ordered migrations (applied by `supabase db push` / `db reset`)
  tests/database/     ← pgTAP tests (`npm run db:test`)
  seed.sql            ← local/dev seed (also re-applied nightly on a demo deployment)
  demo/after-seed.sql ← demo branding overlay
```
