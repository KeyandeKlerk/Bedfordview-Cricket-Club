# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Bedfordview Cricket Club (BCC) web app — a Next.js 15 + Supabase platform for managing cricket matches, live scoring, player stats, club membership, availability tracking, team selection, and notifications.

## Commands

```bash
npm install        # Install dependencies
npm run dev        # Start dev server at http://localhost:3000
npm run build      # Production build
npm run start      # Start production server
npm run lint       # Run ESLint
npm test           # Run all unit tests (vitest)
npx vitest run lib/cricket/__tests__/engine.test.ts   # Run a single test file
npm run test:e2e          # Run Playwright e2e tests (headless)
npm run test:e2e:ui       # Run Playwright e2e tests with UI
npm run test:e2e:report   # Show last Playwright report
```

## Environment Setup

Copy `.env.local.example` to `.env.local` and fill in:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only)
- `NEXT_PUBLIC_SITE_URL`

> **Status:** the database was rebuilt from scratch in P1 (branch `p1-database-foundation`). The Next.js app has **not yet been migrated** to the new schema — it is expected to be broken against it until P2. Treat the sections below as the target data model; app code still references the retired one.

### Database workflow (Supabase CLI)
Config is `supabase/config.jsonc` (CLI 3.4.0). Migrations are CLI-managed, never run by hand in the SQL Editor.
```bash
npm run db:start    # start local Supabase (Docker)
npm run db:reset    # re-apply all migrations + supabase/seed.sql (dev personas and fixtures)
npm run db:test     # reset WITHOUT seed, then run pgTAP tests (supabase/tests/database/*.test.sql); re-run db:reset to restore the seed
npm run db:lint     # schema lint, fails on warnings
npm run db:types    # regenerate lib/database.types.ts (CI fails if it drifts)
supabase db push    # apply migrations to a linked remote project
```
Migrations (`supabase/migrations/`, one per domain, in order):
- `…000100_foundation` — schemas (`public`, `private`, `audit`), privileges, enums, RPC/rate-limit helpers
- `…000200_club` — `club_settings`, `club_entitlements` (operator-only), billing enforcement, `bootstrap_club`
- `…000300_people` — `user_roles` capabilities, `players` / `player_private`, guardians, consents, claim workflow
- `…000400_cricket` — seasons, competitions, matches, innings, ball_events, match_players + rule functions
- `…000500_scoring` — scoring lock, match setup, `record_ball`, undo/correction, match completion
- `…000600_availability_selection` — availability windows/responses, selections
- `…000700_commerce` — products, orders (state machine via RPCs), memberships
- `…000800_content_comms` — articles, notifications, enquiries, storage buckets
- `…000900_audit` — append-only trigger-based audit log
- `…001000_stats_views` — security-invoker stats and scorecard views

`supabase/seed.sql` is local/dev only (never used by provisioning). It creates confirmed users `admin@`, `coach@`, `scorer@`, `shop@`, `player@`, `guardian@` `local.test` (password `Password123!`), 14 players (2 juniors), a season, competition, ground, two opponents, one completed match scored through the real RPCs, one upcoming fixture with an open availability window, and two products.

### Granting roles
Roles are independent **capabilities** in `user_roles`: `admin`, `coach`, `scorer`, `shop`. There is no hierarchy; `admin` implies all. `guardian` is a relationship (`player_guardians`), and `player` means a linked `players.user_id`, not a role. `admin`/`shop` require an `aal2` session when `club_settings.require_admin_mfa` is on (default off).

The first admin is created by `private.bootstrap_club(settings jsonb, admin_user_id uuid)` (service role only). After that, admins grant and revoke through RPCs (callable from SQL with an admin JWT):
```sql
select public.grant_role('<auth-user-uuid>', 'coach');
select public.revoke_role('<auth-user-uuid>', 'coach');
```
The last admin cannot be removed (`LAST_ADMIN`). `public.my_capabilities()` returns the caller's capabilities. Do not write to `user_roles` directly.

## Architecture

**Stack:** Next.js 15 App Router, React 19, TypeScript, Supabase (PostgreSQL + Auth + Realtime)

**Key lib files:**
- `lib/supabase/client.ts` — browser Supabase client
- `lib/supabase/server.ts` — server/service role client
- `lib/supabase/realtime.ts` — typed Realtime channel helpers
- `lib/cricket/types.ts` — BallEvent, MatchPlayer, InningsState, Role etc.
- `lib/cricket/engine.ts` — computeInningsState, computeStrikeAfterBall, totalBallRuns, bowlerRuns
- `lib/cricket/validators.ts` — validateBall (client-side; the authoritative validation is `record_ball`)
- `lib/cricket/phases.ts` — detectPhase (scorer UI state machine)
- `lib/cricket/commentary.ts` — ball-by-ball commentary generator
- `lib/cricket/reportGenerator.ts` — match report text generation
- `lib/offline/queue.ts` — Dexie IndexedDB queue (v2 schema: `balls` + `pendingAnnotations`) with memory fallback; exports `queueAnnotation`, `flushAnnotations`, `mergeAnnotationIntoBallQueue`
- `lib/cricket/partnerships.ts` — `computePartnerships` extracted from results page, shared with analytics
- `lib/scoring-lock.ts` — optimistic lock for multi-scorer concurrency (acquireLock, renewLock, releaseLock, initiateHandover, acceptHandover)
- `lib/stats/formatters.ts` — shared stat formatters: overs(), fmt(), bestFigures(), formatDate()
- `lib/stats/types.ts` — TypeScript types for stats views
- `lib/supabase.ts` — legacy compat re-exports (Player type, isAdmin, isScorer, getCurrentPlayer)
- `lib/supabase-server.ts` — `getCurrentPlayerServer()` — fetches user + linked player + highest-privilege role
- `lib/queries.ts` — legacy query helpers normalising new schema to old shape

**Data flow:** Server components use `async/await` Supabase queries directly; client components use Supabase client in `useEffect`. Public pages use ISR (`revalidate: 60–300`). API routes exist for privileged server-side operations that require the service role key (role assignment, player creation, order management).

**Auth & roles:** Supabase Auth (email/password). Independent capabilities `admin`, `coach`, `scorer`, `shop` (no hierarchy; admin implies all) stored in `user_roles`; DB helpers `private.has_capability()` / `public.my_capabilities()` always use `auth.uid()`. `getCurrentPlayerServer()` and other app auth helpers still assume the old hierarchy until P2.

**Middleware (`middleware.ts`):** Runs on all non-static routes. Calls `supabase.auth.getUser()` to refresh expired sessions and write updated cookies. Also redirects unauthenticated users away from protected prefixes (`/admin`, `/dashboard`, `/availability`, `/selection`, `/notifications`) to `/login?next=<path>`. **Critical:** must pass Supabase's original cookie options unchanged — do NOT force `httpOnly: true` or the browser Supabase client cannot read auth cookies, breaking client-side auth state.

**SessionGuard (`components/layout/SessionGuard.tsx`):** Client component mounted in admin and dashboard layouts. Validates the session against the Supabase server on mount (`getUser()`) and watches for `SIGNED_OUT` events — redirects to `/login` if either fires. Catches the split-session edge case where the server cookie is valid but the browser JWT has expired.

**Database tables (`public`, all RLS-enabled, FKs indexed, audited):**
- Club: `club_settings` (branding, bank details, order prefix, junior display, MFA/membership flags), `club_entitlements` (plan, features, billing status — writable by `service_role` only)
- People: `user_roles`, `players` (public identity), `player_private` (email/phone/DOB/medical — self, guardian, coach, admin only), `player_guardians`, `player_claims`, `player_claim_invites`, `consents`
- Cricket: `seasons`, `competitions`, `grounds`, `opponents`, `matches`, `match_players`, `innings`, `ball_events`
- Availability/selection: `availability_windows`, `player_availability`, `selections`
- Commerce: `products`, `orders`, `order_items`, `memberships`
- Content/comms: `articles`, `notifications`, `enquiries`
- `private` schema (no client access): `scoring_sessions`, `rate_limits`, `undone_balls`; audit log lives in the `audit` schema.

**Write model:** clients do not write cricket, order, claim, availability or selection state directly. They call `public` RPCs (SECURITY INVOKER wrappers over SECURITY DEFINER functions in `private`) which re-check identity/capability, billing state and entitlements. Errors are `P0001` with the code in the message (`NOT_AUTHENTICATED`, `FORBIDDEN`, `CLUB_SUSPENDED`, `FEATURE_DISABLED`, `RATE_LIMITED`, `NOT_FOUND`, `INVALID_INPUT`, `LAST_ADMIN`, `INVALID_TRANSITION`, `DEADLINE_PASSED`, `NOT_LOCK_HOLDER`, `LOCK_HELD`, `SEQUENCE_CONFLICT`, `INNINGS_NOT_IN_PROGRESS`, `INVALID_BALL`, `MATCH_STARTED`, `MATCH_COMPLETED`, `MEMBERSHIP_REQUIRED`, `CLAIM_EXISTS`). A `suspended` club is read-only except `mark_notifications_read`, consent withdrawal and auth.

**Public RPCs:**
- Roles/club: `grant_role`, `revoke_role`, `my_capabilities`
- People: `update_my_player_private`, `add_dependant`, `give_consent`, `withdraw_consent`, `submit_claim`, `cancel_claim`, `review_claim`, `invite_dependant_claim`
- Scoring: `acquire_scoring_lock`, `renew_scoring_lock`, `release_scoring_lock`, `request_handover`, `accept_handover`, `start_match`, `amend_match_setup`, `start_innings`, `record_ball`, `undo_last_ball`, `correct_ball`, `end_innings`, `declare_innings`, `complete_match`, `abandon_match`
- Availability/selection: `submit_availability`, `save_selection`, `announce_selection`, `confirm_selection`, `withdraw_selection`
- Commerce: `create_order`, `get_order_by_token` (guest lookup; returns NULL for unknown tokens), `mark_order_paid`, `fulfil_order`, `cancel_order`, `refund_order`
- Comms: `submit_enquiry`, `mark_notifications_read`

**Views (all `security_invoker`):**
- Public-safe names: `public_players`, `public_match_players`, `public_selections`, `public_player_names` — junior display follows `club_settings.junior_display` (`full | first_name_initial | hidden`, default `first_name_initial`); anon-facing code must never join `players` directly
- Scoring/live: `live_match_state`, `match_scoring_status`, `batting_scorecard`, `bowling_scorecard`
- Stats: `career_*`, `season_*`, `competition_*` (batting/bowling/fielding), `player_reliability` (coach/admin), `player_membership_status`
- Analytics: `batter_bowler_matchups`, `phase_batting_stats`, `phase_bowling_stats`, `partnership_stats`, `dismissal_analysis`, `scoring_intent`, `bowling_pair_stats`
- `audit_events` (admin)

**Scheduled jobs (pg_cron, defined in migrations):** `availability-deadline-reminders` (hourly), `membership-expiry`, `billing-suspend-after-grace`, `scoring-session-reaper`, `rate-limit-cleanup`, `audit-retention`. Every job body sets `app.source` so the audit log attributes service/cron writes.

## Identity Bridge (players ↔ auth.users)

`players.user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL` links cricket identities to login accounts. Players claim their profile via `/admin/profile/claim`. Until claimed, `player_id` is null in session data. The scorer, availability, and selection pages all work without a claim — claiming just unlocks personal dashboards.

## Styling

**Design system:** Deep navy background (`#050c1a`), blue accent (`#2563eb`, `#3b82f6`), sky highlight (`#38bdf8`). Fonts: `Syne` (display/headings) + `Outfit` (body) via Google Fonts. Full-page blue mesh grid via `body::before`. CSS variables in `app/globals.css` `:root`. Utility classes (`.btn`, `.badge`, `.card`, `.table`, `.container`, `.grid-*`) defined globally. Page-specific styles use scoped `<style>` tags. Mobile-first, breakpoints at 768px/900px.

**Legacy alias:** `--lime` is mapped to `--blue-mid` in globals.css to avoid breaking scorer components that still reference it.

## Routes

### Public
- `/` — Homepage with hero, upcoming fixtures preview, results preview, CTA
- `/fixtures` — Upcoming matches grouped by month
- `/results` — Completed matches list
- `/results/[id]` — Full match scorecard (innings, batting, bowling, FoW)
- `/stats` — Career batting and bowling tables
- `/stats/[id]` — Individual player career stats (5 tabs: Batting, Bowling, Fielding, Matchups, Advanced)
- `/squad` — Player grid
- `/live` — **Live scores page** — polls every 30s, queries `innings.status = 'in_progress'` (not `matches.status`), shows score and chasing target
- `/matches/[id]` — Real-time public scorecard (Supabase Realtime + polling fallback)
- `/(public)/news` — Club news articles
- `/(public)/membership` — Membership purchase
- `/(public)/shop` — Club shop
- `/gallery`, `/contact` — Static content pages
- `/junior/fixtures`, `/junior/results`, `/junior/stats` — Junior section equivalents
- `/analytics` — Season analytics overview: run rate, phase breakdown, partnerships, match links
- `/analytics/match/[id]` — Full match analytics: run rate chart, fall of wickets, required rate, phase breakdown, Tier 2 professional charts (wagon wheel, pitch map, shot type, quality)
- `/login`, `/register` — Auth pages

### Admin (require scorer/admin/coach/shop role — enforced in `app/admin/layout.tsx`)
- `/admin/matches` — Match list with Score/View/Delete actions
- `/admin/matches/new` — Create fixture
- `/admin/matches/[id]/score` — **Scorer interface** (ScorerShell) — pre-populated from coach selections; supports club and professional scoring modes
- `/admin/matches/[id]/select` — **Coach XI selection** — filter by competitions.category, override modal for unavailable players
- `/admin/players` — Player management
- `/admin/seasons` — Season management
- `/admin/users` — User role assignment
- `/admin/opponents` — Opposition clubs
- `/admin/competitions` — Leagues & cups
- `/admin/availability` — Availability windows list + create
- `/admin/availability/[id]` — Window detail: player responses + linked matches with "Select XI →" per match
- `/admin/news` — News article management
- `/admin/orders` — Order management
- `/admin/products` — Shop product management
- `/admin/profile/claim` — Link auth account to player record

### Player-facing
- `/availability/[windowId]` — 2-tap availability submission (available / tentative / unavailable + optional note)
- `/selection/[matchId]` — 1-tap selection confirmation, team list, withdraw flow
- `/notifications` — Full notification feed with mark-read and real-time updates

### Dashboard
- `/dashboard` — Member hub: live match, upcoming fixtures, recent results, admin panel, profile

### Redirects
- `/match/[id]/live` → `/matches/[id]`
- `/match/[id]/score` → `/admin/matches/[id]/score`

### Notification Bell
`components/NotificationBell.tsx` — fixed top-right on admin pages. Subscribes to `notifications` table via Realtime. Links to `/notifications`.

### API Routes
All require a Bearer token + admin role check (except `/api/auth/register`):
- `POST /api/admin/set-role` — assign scorer/admin role; legacy — replaced by `grant_role` / `revoke_role` and the trigger-based audit log (P2)
- `POST /api/admin/create-player` — create a new player record
- `POST /api/auth/register` — public registration
- `GET /api/match-report/[id]` — generate text match report
- `GET/POST /api/orders` — order creation and listing
- `POST /api/orders/[id]/confirm` — confirm an order
- `GET /api/orders/export` — CSV export of orders
- `GET/PUT/DELETE /api/products/[id]` — product management
- `POST /api/on-selection-announced` — legacy proxy to a retired edge function (remove in P2)

## Edge Functions

**All retired.** `supabase/functions/` is empty. Notifications are created in the database (`private.notify`, with `idempotency_key` in the format `{type}:{entity_id}:{user_id}` to prevent duplicates; selection keys also carry the announcement version) by triggers/RPCs (availability window created, selection announced or removed, match completed) and pg_cron jobs. Order-paid membership activation happens inside `mark_order_paid`; ball validation lives in `record_ball`. There is no outbox/email delivery yet (planned for P4). App routes under `app/api/*` that proxy to the retired functions are P2 work.

## Professional Scoring Mode

Matches have a `scoring_mode` column (`'club' | 'professional'`). Set per match at creation; defaults come from `club_settings.default_scoring_mode` (`club` | `professional`; professional needs the `professional_scoring` entitlement, enforced in `record_ball`).

**Club mode:** standard ball-by-ball scoring, no annotation panel.

**Professional mode:** after each ball, a bottom-sheet `BallAnnotationPanel` appears (always skippable). Contains:
- `WagonWheelPicker` — tap-on-SVG field; stores raw normalised coordinates (`wagon_x`, `wagon_y` in -1 to 1)
- `PitchMapPicker` — tap-on-SVG pitch; snaps to `pitch_length` × `pitch_line` cell
- `ShotTypePicker`, `BowlingTypePicker`, `QualityPicker`
- RHB/LHB toggle — mirrors wagon wheel off-side shading and pitch column order for left-handed batters

**Persistence:** bowling type and batter handedness are remembered per player for the match session (`bowlerTypeMap`, `batterHandednessMap` in ScorerShell, keyed by match_player_id).

**End-of-over:** in professional mode the change-bowler prompt is deferred until after the annotation panel is dismissed (via `changeBowlerPending` flag).

**Offline annotation safety:**
- Ball still in Dexie queue → annotation merged directly into the queued ball row
- Ball already synced, scorer offline → annotation stored in `pendingAnnotations` Dexie table, flushed after connectivity restored (called at end of `flushQueue()`)

## Scorer Shell (`components/scorer/ScorerShell.tsx`)

Phase state machine driven by `lib/cricket/phases.ts`:
`setup_bcc_xi` → `setup_opp_xi` → `captain_keeper` → `toss` → `select_openers` → `scoring` → `innings_break` → `match_complete`

**Pre-population from selections:** If coach has selected an XI via `/admin/matches/[id]/select`, the scorer page loads `selections` first and pre-checks those 11 players. Falls back to full active player list for legacy matches with no selections.

**Critical:** When "Start Scoring" is clicked for innings 1, the scorer:
1. Creates `innings` row with `status = 'in_progress'`
2. Updates `matches.status = 'in_progress'` (required for live page)

In the new model setup and scoring go through RPCs (`start_match`, `start_innings`, `record_ball`, …) and require the `scorer` capability plus the scoring lock; direct table writes are not granted.

**Scoring lock (server-enforced):** one session per match, held in `private.scoring_sessions` (not on `matches`). `acquire_scoring_lock(match_id, session_id)` uses `auth.uid()` and the `scorer` capability; the lock expires after 2 minutes without `renew_scoring_lock` (heartbeat ~30s); a reaper job clears stale rows. Setup and scoring RPCs raise `NOT_LOCK_HOLDER` / `LOCK_HELD`. Handover: `request_handover` then `accept_handover`. `record_ball` is idempotent on the client-generated ball `id` and takes an `expected_sequence`; a stale one raises `SEQUENCE_CONFLICT`. Undo/correction go through `undo_last_ball` / `correct_ball`; `complete_match` / `abandon_match` finish the match.

## Availability & Selection Flow

1. **Coach/admin creates a window** → `availability_windows` row (per season, with a deadline) → a database trigger notifies active players
2. **Players submit** → `submit_availability(window_id, player_id, status, note)`; guardians act for their dependants; `DEADLINE_PASSED` after the deadline; window/player are immutable once set
3. **Reminders** → `availability-deadline-reminders` pg_cron job notifies non-responders ahead of the deadline
4. **Coach selects XI** → `save_selection(match_id, picks)` (coach/admin; per-club `require_membership_for_selection` can raise `MEMBERSHIP_REQUIRED`, overridable with an audited reason)
5. **Coach announces** → `announce_selection(match_id)` notifies selected players; anon sees announced selections only via `public_selections`
6. **Players confirm/withdraw** → `confirm_selection` / `withdraw_selection`; locked once the match starts
7. **Scorer opens match** → `start_match` takes the two XIs (club players by `player_id`, opposition by name)

## Live Page Notes

Live state now comes from the `live_match_state` / `match_scoring_status` views (P2 rebuilds `/live` on them). If a match is missing from live, check that the scorer holds the `scorer` capability (`select public.my_capabilities()`), the scoring lock is held, and `matches.status = 'in_progress'`.

## Key Cricket Logic

- `totalBallRuns(ball)` = runs_off_bat + extras_runs
- `bowlerRuns(ball)` = 0 for bye/leg_bye/penalty; runs_off_bat + extras_runs for wide/no_ball
- `isLegalDelivery(ball)` = NOT (wide OR no_ball)
- End-of-over swap + odd runs = net cancel (original striker faces next over)
- `nextBallIsFreeHit` = last ball was a no_ball
- Bye breaks a maiden

## Dependencies

- `dexie` — IndexedDB wrapper for offline queue
- `swr` — React data fetching (available)
- `vitest`, `@vitejs/plugin-react` — unit test framework
- `@playwright/test` — e2e test framework
