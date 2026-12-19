# App Switch-over to the New Schema (P2a) — Design

**Date:** 2026-12-02
**Status:** Built; merged to `main` (P2a in `docs/production-readiness.md`)
**Branch:** `p1-database-foundation` (continues; merge to `main` only after this lands)
**Tracker:** `docs/production-readiness.md` (P2-* items, "P1 follow-ups", "P2 contract")
**Depends on:** `docs/superpowers/specs/2026-12-01-database-foundation-design.md` (P1, done)

---

## 1. Intent

P1 replaced the database with a least-privilege, RPC-driven, audited schema. The Next.js app still talks to
the retired schema in ~80 files (≈170 direct table writes, 20 API routes, a 1,657-line scorer) and is broken
against it. This project makes the app work on the new database, routes every write through the new RPCs
with the signed-in user's session, and picks up the audit fixes that fall out of the switch.

**Success:** on a fresh local stack (`npm run db:reset`), every existing user journey works end-to-end with the
seeded personas; no page or route uses the service-role key except the few account-admin operations that
genuinely need it; database error codes reach users as clear messages; and the e2e suite proves it against
the real database (no REST mocks).

## 2. Goals

1. Every page, component, and remaining route reads and writes through a typed data layer (`lib/db/`) built
   on the generated `lib/database.types.ts`.
2. All writes use the user's session and the P1 RPCs / RLS — never the service-role key — except account
   administration that requires Supabase Auth Admin.
3. Capability-based UI: navigation, admin sections and actions are shown per capability; no role ladder.
4. Coupled audit fixes land: order confirmation page (P2-4), contact form (P2-5), password reset +
   email-confirmed signup (P2-6, P2-12), scoring lock wired in (P2-1), per-section admin gating (P2-15),
   homepage wins from structured result (P2-17), stats from SQL views not raw balls (P2-11), live page follows
   match status and innings changes (P2-10, P2-26), retired routes/crons removed.
5. Test pyramid: data-layer integration tests against local Supabase; e2e suite rewritten against the seeded
   local database with real logins; existing pure unit tests kept green.

## 3. Non-goals (next projects)

- Scoring engine correctness fixes (P2-2 wide-first-ball, P2-3 penalty, P2-8 correction cascade, P2-9 stuck
  scorer, P2-19..23, P2-25, P2-36, P2-37) — **P2b**.
- Offline queue redesign as an idempotent outbox (P2-7) — **P2b**. This project adapts the existing queue
  minimally (§7.6).
- CSP (P2-14), WCAG pass (P2-33), page-file splits (P2-35), ISR/force-dynamic (P2-18) — **P2c**.
- Email delivery, POPIA UI, payments gateway, renewals, rosters — **P4**. SaaS de-branding beyond what the
  data layer naturally removes — **P3**.

## 4. Anti-goals

- Any client or server code using `SUPABASE_SERVICE_ROLE_KEY` for an action a user RPC can do.
- Re-introducing direct table writes where an RPC exists, or bypassing RLS for convenience.
- Showing scorer free text (commentary, substitute names, penalty reason, end reason) to anonymous users.
- Reading `players` names for public pages instead of `public_players` / `public_match_players` /
  `public_player_names` (junior display rule).
- E2E tests that mock the database.

## 5. Constraints

- Next.js 16 App Router, React 19, `@supabase/ssr`; Supabase local stack via CLI 3.4.0 (`supabase/config.jsonc`).
- P2 contract (tracker) is binding: anon RPCs (`create_order` guest, `get_order_by_token`, `submit_enquiry`)
  are called **from the browser** so rate limits key correctly; list `club_settings` columns explicitly for
  anon; dependants are inactive until a coach/admin activates them.
- Email confirmation is on; local email goes to Inbucket (Supabase local) — e2e reads confirmation links
  from Inbucket's API where needed, or uses pre-confirmed seeded personas.
- Scoring RPC contracts from P1 (lock order, `record_ball(ball jsonb, expected_sequence int, session_id uuid)`
  idempotent on `ball.id`, `SEQUENCE_CONFLICT` DETAIL carries current max, `undo_last_ball`, `correct_ball`
  revalidates whole innings).

## 6. Approaches considered

| Approach | Trade-off | Outcome |
|----------|-----------|---------|
| **A. Typed `lib/db/` data layer per domain, migrate page by page** | One place for queries, RPC calls, error mapping, tests; extra layer up front | **Chosen** |
| B. Rewrite queries inline in each file | Faster start; 80 ad-hoc rewrites, inconsistent errors, nothing to unit-test | Rejected |
| C. DB compatibility views mimicking the old schema | Undoes the clean start; keeps old weaknesses | Rejected |

## 7. Design

### 7.1 Supabase clients (`lib/supabase/`)

- `lib/supabase/browser.ts` — `createBrowserClient<Database>` (anon key, user session from cookies).
- `lib/supabase/server.ts` — `createServerClient<Database>` bound to request cookies (server components,
  server actions, route handlers). `import 'server-only'`.
- `lib/supabase/admin.ts` — service-role client, `import 'server-only'`, exported only to `lib/db/admin/*`.
  A lint rule (`no-restricted-imports`) forbids importing it anywhere else.
- Every request forwards an `x-request-id` header (generated per request) so audit rows correlate.
- Retire `lib/supabase.ts`, `lib/supabase-server.ts`, `lib/queries.ts`, `anonSupabase`, `serverSupabase`.

### 7.2 Data layer (`lib/db/`)

One module per domain; each exports plain async functions taking a typed client as the first argument
(so the same function works from server components, server actions and the browser):

| Module | Covers |
|--------|--------|
| `lib/db/errors.ts` | `DbError` class; `toDbError(postgrestError)` parses `P0001` MESSAGE codes; `userMessage(code)` copy table for every code in the P1 global constraints; `isDbError(e, code)` |
| `lib/db/session.ts` | `getSession(client)` → `{ user, capabilities: Capability[], playerId, isGuardian }` via `auth.getUser()` + `my_capabilities()` + own player lookup; `hasCapability(session, cap)` |
| `lib/db/club.ts` | `getClubSettings` (explicit anon-safe column list; bank columns only for authenticated), `getEntitlements`, `hasFeature`, `updateClubSettings`, reference data CRUD (seasons, competitions, grounds, opponents) |
| `lib/db/people.ts` | squad (`public_players`), player admin CRUD (coach/admin), `player_private` read/update, `addDependant`, `myDependants`, claims (`submitClaim`, `cancelClaim`, `reviewClaim`, `inviteDependantClaim`), consents, `grantRole`/`revokeRole`, `listRoles` |
| `lib/db/cricket.ts` | fixtures/results lists, match detail, scorecards (`batting_scorecard`, `bowling_scorecard`, `public_match_players`), `live_match_state`, fixture create/update (coach/admin) |
| `lib/db/scoring.ts` | `acquireLock`, `renewLock`, `releaseLock`, `requestHandover`, `acceptHandover`, `getScoringStatus`, `startMatch`, `amendMatchSetup`, `startInnings`, `recordBall`, `undoLastBall`, `correctBall`, `endInnings`, `declareInnings`, `completeMatch`, `abandonMatch` |
| `lib/db/availability.ts` | windows CRUD (coach), `submitAvailability`, responses, `saveSelection`, `announceSelection`, `confirmSelection`, `withdrawSelection`, `public_selections`, `player_reliability`, `player_membership_status` |
| `lib/db/commerce.ts` | products (active / all for shop), `createOrder` (browser), `getOrderByToken` (browser), own orders, shop order list + transitions (`markOrderPaid`, `fulfilOrder`, `cancelOrder`, `refundOrder`), memberships, CSV export rows |
| `lib/db/content.ts` | articles (published / admin all, CRUD), notifications (list, `markNotificationsRead`, Realtime channel helper), enquiries (`submitEnquiry` browser, admin list/update), storage upload helpers per bucket |
| `lib/db/stats.ts` | all stats/analytics views (career/season/competition, matchups, phases, partnerships, dismissals, scoring intent) |
| `lib/db/audit.ts` | `listAuditEvents(filters)` (admin; P1 follow-up parameterised RPC added here — see §7.9) |
| `lib/db/admin/accounts.ts` (server-only, service role) | `listAccounts` (auth users + capabilities), `inviteUser(email)`, `deleteAccount(userId)` — each first verifies the caller's session has `admin` via `my_capabilities()` |

Rules: no component builds a query; every write function returns typed data or throws `DbError`; list
functions paginate with `.range()` (no silent 1,000-row truncation).

### 7.3 Routes, server actions, middleware

- **Delete:** `api/admin/claims`, `api/admin/club-config`, `api/admin/create-player`, `api/admin/selections`,
  `api/admin/set-role`, `api/auth/register`, `api/cron/*` (pg_cron replaces them), `api/dependents/*`,
  `api/on-selection-announced`, `api/orders/[id]/confirm`, `api/orders` (POST), `api/products/*`,
  `api/match-report/[id]`. Remove `vercel.json` crons.
- **Keep as route handlers (user session, no service role):** `api/orders/export` (shop/admin CSV, uses
  `lib/csv.ts` with the `\t`/`\r` fix P2-30), `auth/confirm` (new; PKCE/OTP exchange for email confirmation and
  recovery links).
- **Server actions** for account admin only (`lib/db/admin/accounts.ts`), invoked from `/admin/users`.
- Mutations from client components call `lib/db/*` with the browser client directly (RLS/RPCs enforce);
  server actions are used only where the server must act (account admin, redirects after auth).
- **Middleware:** keep session refresh; protected prefixes unchanged; **remove the E2E auth bypass** (real
  logins in e2e). Login `next` validated with `new URL(next, origin)` same-origin (P2-27).

### 7.4 Auth & account flows

- **Register** (`/register`): `supabase.auth.signUp` (email confirmation on) → "check your email" screen.
  Child registration becomes: confirm → sign in → `/dashboard/family` "Add child" (`addDependant`), which
  shows "awaiting club approval" until activated.
- **Confirm** (`/auth/confirm`): exchanges the token, then redirects to `next` (default `/dashboard`).
- **Forgot / reset password** (`/forgot-password`, `/reset-password`): `resetPasswordForEmail` with redirect
  to `/auth/confirm?next=/reset-password`, then `updateUser({ password })`.
- **Claim profile** (`/claim-profile`): `submitClaim`; juniors only with a guardian invite (shows guidance).
- **Admin MFA:** when `club_settings.require_admin_mfa` is true, admin/shop users without `aal2` see an
  enrolment/challenge screen (`/admin/mfa`) using `supabase.auth.mfa.*`; `my_capabilities()` already omits
  admin/shop at `aal1`. Locally the flag is off.

### 7.5 Capability-driven UI

- `getSession` in the root layout supplies capabilities to a `SessionProvider` (client) and to server
  components.
- `/admin` layout admits users with any capability; each admin section guards itself and the admin nav lists
  only permitted sections: users/settings/seasons/grounds/opponents/news/audit → admin; competitions,
  players, availability, selection → coach (+admin); scoring → scorer (+admin); orders/products → shop
  (+admin). Server-side guard: section layouts call `requireCapability()` and `notFound()` otherwise.
- New admin pages: **Audit log** (`/admin/audit`, filters by table/actor/date), **Enquiries**
  (`/admin/enquiries`), **Pending approval** inside `/admin/players` (activate new dependants and self-registered adults), **Claims** review
  inside `/admin/users` (existing UI, new RPCs).
- Entitlements: `hasFeature()` hides pro scoring, analytics, shop and juniors UI when disabled; a billing
  banner shows for `past_due`; `suspended` shows a read-only banner and disables write controls (the DB
  enforces regardless).

### 7.6 Scoring (switch-over scope only)

- Score page loads match, innings, `public_match_players`/`match_players`, balls via `lib/db`.
- **Lock (P2-1):** on mount `acquireLock(match, sessionId)` (sessionId = `crypto.randomUUID()` per tab,
  persisted in `sessionStorage`); heartbeat `renewLock` every 30 s; `releaseLock` on `pagehide`; on
  `LOCK_HELD` render read-only with the holder's name and a "request handover" action; on `NOT_LOCK_HOLDER`
  during a write, drop to read-only and show who holds it.
- **Setup phases** stay client-side; the final confirm calls `startMatch` (XI + toss) then `startInnings`
  (openers). `amendMatchSetup` available before the first ball.
- **Ball submission:** client generates `ball.id = crypto.randomUUID()`; calls
  `recordBall(ball, expectedSequence, sessionId)`; server returns the stored row (sequence/over/ball computed
  server-side) which replaces the optimistic row. Display state is computed from server rows with the
  existing engine (its known bugs are P2b).
- **Offline (minimal adapter):** the Dexie queue stores `{ballPayload, expectedSequence}`; flush replays in
  order through `recordBall` (idempotent on id); on `SEQUENCE_CONFLICT` refetch balls and stop flushing with a
  visible "needs attention" state; flush also runs on mount and on `online`. Undo/correct require online
  (buttons disabled offline with an explanation). Full outbox redesign is P2b.
- Undo → `undoLastBall`; corrections → `correctBall` (the existing modal's fields); end/declare/complete/
  abandon → RPCs. Professional annotations are part of the ball payload (gated by `hasFeature
  ('professional_scoring')`); post-ball annotation on an already-synced ball uses `correctBall`.
- Remove `validate-ball` usage and `lib/scoring-lock.ts` (replaced by `lib/db/scoring.ts`).

### 7.7 Public pages

- Fixtures/results/scorecards/live/stats/records/players/squad/junior pages read views via `lib/db`.
- **Live (P2-10, P2-26):** list = matches with status `in_progress` or `innings_break`; match page subscribes
  to `matches`, `innings` and `ball_events` changes for that match (INSERT/UPDATE/DELETE), refetches on
  `visibilitychange`; uses `matches.overs_per_innings`. Anon payloads omit free text by design; ball text is
  generated client-side from structured fields (`lib/cricket/commentary.ts`).
- **Homepage wins (P2-17):** count `result_type = 'win'`.
- **Stats (P2-11):** no raw-ball aggregation in the browser; analytics/match pages read views or, where a
  per-ball chart is needed (wagon wheel, pitch map), fetch that match's balls with pagination.
- **Shop / membership:** browser `createOrder`; confirmation page `/shop/order/[id]` for signed-in owners
  (server, user session) and `/order?token=…` for guests (browser `getOrderByToken`) showing bank details
  (P2-4). Membership purchase requires sign-in and choosing own/dependant player.
- **Contact (P2-5):** browser `submitEnquiry` with honeypot field; email shown from club settings.
- **Gallery:** hidden from nav until P4; route returns 404 behind `hasFeature('gallery')`-style check is not
  needed — simply remove from nav (page stays, placeholder copy marked "coming soon").

### 7.8 Club-generic leftovers touched by the switch

Every string the switch touches that hard-codes "Bedfordview"/"BCC" moves to `club_settings` (login copy,
contact, order reference display, OG images, report generator). A Vitest test greps `app/`, `components/`,
`lib/` for `Bedfordview` / `BCC-` (allowlist: tests, docs) and fails on hits (P3-1 head start).

### 7.9 Small DB additions (one new migration, P1 follow-ups the switch needs)

`supabase/migrations/20261202000100_app_switchover.sql`:
- `grant select (opening_striker_id, opening_non_striker_id, opening_bowler_id) on public.innings to anon;` +
  meta-test pinning anon column sets on `innings` and `ball_events`.
- `public.list_audit_events(table_name text, record_id text, actor uuid, from_ts timestamptz, to_ts
  timestamptz, page_size int, before_id bigint)` — admin-only, filters in SQL (replaces full-scan use of
  `audit_events` in the UI).
- `public.create_my_player(...)` — see §9a item 2.
- `public.award_penalty_runs(match_id, to_side, runs, reason, session_id)` per the P1 follow-up (scorer UI
  "penalty to fielding side" uses it); suspension dummy-args + tests.
Each with pgTAP tests; `npm run db:types` regenerated.

### 7.10 Testing

- **Unit (Vitest, existing):** keep green; add `lib/db/errors.ts` tests (code → message coverage for every P1
  error code).
- **Integration (Vitest, new project `integration`):** `tests/integration/*.test.ts` run against the local
  stack (`npm run db:reset` first): each `lib/db` module exercised as the relevant seeded persona (sign in with
  password via the anon client) — happy path + one permission-denied path + one error-code mapping per module.
- **E2E (Playwright):** delete `helpers/supabase-mock.ts` and REST mocks; `auth.setup.ts` logs in each seeded
  persona and saves `storageState` per persona; specs rewritten per journey (public browsing, live scoring
  incl. lock + offline flush, availability → selection → confirm, shop checkout guest + member → shop marks
  paid → membership visible, claims, dependants activation, admin sections gating, password reset via
  Inbucket, contact form → admin enquiries). Tests that mutate state run serially or create their own fixtures
  through `lib/db`; `npm run db:reset` before the suite.
- **CI:** `ci.yml` e2e job starts Supabase (`supabase/setup-cli`), `db reset`, builds, runs Playwright;
  integration job likewise. Remove `E2E_AUTH_BYPASS_ENABLED`.

### 7.11 Ordering of work (for the plan)

1. Clients + types + `lib/db/errors` + `session` + lint guard; remove legacy client modules (app won't compile
   until pages migrate — expected on this branch).
2. DB additions migration (§7.9).
3. Domain modules with integration tests: club → people → cricket/stats → availability → commerce → content →
   scoring → audit/admin accounts.
4. Pages by area: public read pages → auth flows → dashboard/family/notifications → availability/selection →
   shop/membership/contact → admin sections (gating + new pages) → scorer.
5. Delete retired routes/crons/helpers; Bedfordview grep test.
6. E2E rewrite + CI; docs (CLAUDE.md, README, tracker statuses).

## 8. Decided by the operator

- P2 split: this project is the switch-over only (plus coupled fixes); engine/outbox and UX/security
  hardening are later projects.
- New adult members self-create an inactive player profile that a coach/admin approves (§9a item 2).
- Approach A: typed per-domain data layer, page-by-page migration.
- E2E against the real local database with seeded personas (no mocks).

## 9. Builder's calls (designer's proposals — review)

- Remove the E2E auth bypass from middleware.
- Child registration moves after email confirmation (`/dashboard/family`).
- Admin MFA screen built now but inert locally (flag off).
- Minimal offline adapter; undo/correct online-only until P2b.
- Gallery removed from nav until P4.
- Three small DB additions bundled here (§7.9).
- New admin pages: audit log, enquiries, pending juniors.

## 9a. Clarifications (builder check, 2026-12-02)

1. **No data carry-over.** Fresh deployment, no legacy data (operator decision D1). No ETL, cutover or rollback
   tasks.
2. **Adult self-registration (operator decision):** self-serve then approval. Add
   `public.create_my_player(first_name, last_name, date_of_birth, phone)` to the §7.9 migration: authenticated
   caller with no linked player; creates an **inactive**, non-junior player linked to `auth.uid()` (adults only
   — DOB must be ≥ 18 years ago, else INVALID_INPUT pointing to the guardian flow) plus its `player_private`
   row (email = auth email); rate-limited; blocked when suspended; audited. The dashboard shows "Create my
   player profile" when the user has no linked player and no pending claim, alongside "Claim an existing
   profile". Pending adults appear in the same coach/admin "Pending approval" list as dependants (activation
   = set `is_active`). pgTAP tests + suspension dummy-args entry.
3. **Realtime for anon:** P1 publishes `ball_events`, `innings`, `matches`, `notifications`; Realtime's
   per-row probe needs only PK select and payloads are filtered per column privilege (verified in the P1
   final re-review), so anon live updates work and simply omit free-text columns. Keep a 15 s polling
   fallback on channel error (existing behaviour).
4. **Match reports:** `api/match-report/[id]` is deleted; report generation moves to the admin news editor —
   "Generate from match" builds text client-side from the scorecard views (`lib/cricket/reportGenerator.ts`,
   club strings from settings) and pre-fills a draft article that an admin edits and publishes. Not anon free
   text (articles are admin-authored).
5. **Penalty to fielding side:** wire the scorer UI to `award_penalty_runs` now (it's a DB contract); totals
   come from `innings_runs`/`live_match_state`. Engine display correctness for penalties is P2b.
6. **Account admin (service role, `lib/db/admin/accounts.ts`):**
   - `inviteUser(email)`: `auth.admin.inviteUserByEmail(email, { redirectTo: <site>/auth/confirm?next=/reset-password })`
     so the invitee sets a password; no role/player linking (admin grants roles afterwards via `grantRole`;
     player linking via claims).
   - `deleteAccount(userId)`: refuse self-deletion; first, as the signed-in admin, `revokeRole` each of the
     target's capabilities (audited with the admin as actor; the DB last-admin rule blocks removing the last
     admin), then service-role `auth.admin.deleteUser`. FKs set linked `players.user_id`/`orders.user_id` to
     NULL; orders/memberships are retained. POPIA erasure (pseudonymisation) is P4, not this action.
   - Both verify `admin` via `my_capabilities()` on the caller's session before using the service client.
7. **Routes:** keep `/match/[id]/live` and `/match/[id]/score` redirects; `/admin/profile/claim` redirects to
   `/claim-profile` (already in protected prefixes); `/dashboard/family` exists and is reused.
8. **Next.js version:** `next@16.2.6` is installed. Keep `middleware.ts` unless the build warns it is
   deprecated, in which case rename to `proxy.ts` per Next 16 (builder's call; behaviour identical).
9. **`x-request-id`:** P1 `audit.capture()` reads `request.headers->>'x-request-id'` (capped at 128 chars).
   Supabase clients send it via `global.headers` per request.
10. **Test isolation:** `npm run db:reset` once per suite run (local and CI). Tests may read seeded data but
    never mutate seeded rows they don't own; mutating tests create their own fixtures (unique names) through
    `lib/db` as the right persona. Playwright `workers: 1` for mutating specs.

## 10. Left to the builder

- Exact component structure inside pages (keep existing look and CSS; split files only where touched heavily).
- Copy for error messages (one table in `lib/db/errors.ts`).
- Pagination sizes; Realtime channel naming.
- Which existing unit tests need adapting to new types vs. deletion (dead code only).

## 11. Risks

- **Scorer regressions:** the largest file; mitigated by keeping the phase UI and engine, swapping only I/O,
  plus e2e scoring journeys against the real DB.
- **Long-broken branch:** the app won't compile mid-way; plan tasks order modules first so types guide the
  page work; merge to `main` only at the end.
- **Email-dependent flows in CI:** use Inbucket API locally/CI; seeded personas are pre-confirmed.
