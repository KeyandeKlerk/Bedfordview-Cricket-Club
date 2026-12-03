# App Switch-over to the New Schema (P2a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Next.js app work on the P1 database through a typed `lib/db/` data layer, with every write via user-session RPCs/RLS, capability-based UI, the coupled audit fixes, and tests against the real local database.

**Architecture:** Three Supabase clients (browser, cookie-bound server, server-only admin). Per-domain `lib/db/*` modules take a typed client and wrap queries/RPCs, mapping `P0001` codes to `DbError`. Pages/components call only `lib/db`. Retired API routes are deleted; account admin uses server actions with the admin client after verifying capabilities. Tests: Vitest unit + Vitest integration (local Supabase) + Playwright e2e against the seeded DB.

**Tech Stack:** Next.js 16.2 App Router, React 19, TypeScript, `@supabase/ssr`, Supabase CLI 3.4.0 local stack, Vitest 2, Playwright 1.59, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-02-app-schema-switchover-design.md` (read §7 and §9a). Also binding: "P2 contract" in `docs/production-readiness.md`; P1 spec §7 for RPC semantics.

## Global Constraints

- Branch `p1-database-foundation`; do not push. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The app does not compile mid-plan (until Task 15). Each task's gate is its own tests + `npx tsc --noEmit -p tsconfig.json` restricted to the files it owns (`npx tsc --noEmit` errors in not-yet-migrated files are expected and ignored until Task 15).
- Service-role key only in `lib/supabase/admin.ts`, imported only by `lib/db/admin/*`; enforced by ESLint `no-restricted-imports`.
- No component/page builds a Supabase query; only `lib/db/*` does.
- Anon RPCs `create_order` (guest), `get_order_by_token`, `submit_enquiry` are called from the browser client.
- Anon reads of `club_settings`, `ball_events`, `innings` list columns explicitly (column-level grants → `select('*')` is 42501).
- Public names only via `public_players`, `public_match_players`, `public_player_names`; never show `commentary`, `*_substitute_name`, `penalty_reason`, `end_reason` to anon.
- Every `lib/db` list paginates with `.range()`; page size 100 unless the view is per-match.
- Error copy lives only in `lib/db/errors.ts`; every P1 code has a message: `NOT_AUTHENTICATED, FORBIDDEN, CLUB_SUSPENDED, FEATURE_DISABLED, RATE_LIMITED, NOT_FOUND, INVALID_INPUT, LAST_ADMIN, INVALID_TRANSITION, DEADLINE_PASSED, NOT_LOCK_HOLDER, LOCK_HELD, SEQUENCE_CONFLICT, INNINGS_NOT_IN_PROGRESS, INVALID_BALL, MATCH_STARTED, MATCH_COMPLETED, MEMBERSHIP_REQUIRED, CLAIM_EXISTS`.
- Capabilities: `admin | coach | scorer | shop`; admin implies all; no ladder. Section gating: admin → users, settings, setup, seasons, grounds, opponents, news, audit, enquiries; coach → competitions, players, availability, selection, matches (fixtures); scorer → scoring; shop → orders, products.
- Seeded personas (password `Password123!`): `admin@local.test`, `coach@local.test`, `scorer@local.test`, `shop@local.test`, `player@local.test`, `guardian@local.test`.
- Integration/e2e assume `npm run db:reset` once per suite; tests never mutate seeded rows they don't own.

## Review Focus

1. **Anon page hits a column-granted table with `select('*')`** → 42501 and a blank page. Expected: every public route renders as anon. Pinned by the e2e "public routes as anon" sweep in Task 16 and the integration test `anon_reads_use_explicit_columns` in Task 4.
2. **Service client leaking outside `lib/db/admin`** (or into a client bundle). Expected: impossible by lint. Pinned by Task 1's ESLint rule test (`eslint` on a fixture importing `@/lib/supabase/admin` fails).
3. **Scorer keeps flushing after losing the lock** → error loop / duplicated UI state. Expected: on `NOT_LOCK_HOLDER` the queue pauses and UI goes read-only. Pinned by Task 7 unit test `flush_stops_on_not_lock_holder` and Task 16 e2e `scorer_lock_takeover`.
4. **Suspended club**: writes fail with a raw error instead of a banner/message. Expected: suspended banner and disabled write controls; any write attempt shows the `CLUB_SUSPENDED` message. Pinned by Task 16 e2e `suspended_club_read_only`.
5. **Hidden juniors visible on a public page** (scorecard, squad, stats, selection) when `junior_display='hidden'`. Pinned by Task 16 e2e `hidden_juniors_not_rendered_for_anon`.

---

### Task 1: Clients, errors, session, guards, test projects

**Files:**
- Create: `lib/supabase/browser.ts`, `lib/supabase/server.ts` (replace contents), `lib/supabase/admin.ts`, `lib/db/errors.ts`, `lib/db/session.ts`, `lib/db/types.ts`
- Create: `lib/db/__tests__/errors.test.ts`, `tests/integration/helpers.ts`, `tests/integration/session.test.ts`, `tests/lint/admin-import.fixture.ts`
- Modify: `vitest.config.ts` (projects `unit` = existing jsdom/node tests; `integration` = `tests/integration/**/*.test.ts`, node env, `fileParallelism: false`), `package.json` (scripts `test:integration`), `eslint.config.mjs` (`no-restricted-imports` for `@/lib/supabase/admin` except `lib/db/admin/**`; ignore `tests/lint/**` in normal lint)
- Delete later (Task 15): `lib/supabase/client.ts`, `lib/supabase.ts`, `lib/supabase-server.ts`, `lib/queries.ts`

**Interfaces (produces):**
- `type Db = SupabaseClient<Database>`; `type Capability = Database['public']['Enums']['capability']` (in `lib/db/types.ts`)
- `createBrowserDb(): Db` (singleton); `createServerDb(): Promise<Db>` (cookies, `server-only`); `createAdminDb(): Db` (`server-only`). Browser/server clients set `global.headers['x-request-id']` (per server request: `crypto.randomUUID()`; browser: per call via fetch wrapper).
- `class DbError extends Error { code: DbErrorCode; detail?: string }`; `toDbError(e: PostgrestError | AuthError | unknown): DbError`; `userMessage(code: DbErrorCode): string`; `isDbError(e: unknown, code?: DbErrorCode): e is DbError`; `unwrap<T>({data, error}): T` (throws DbError).
- `type Session = { userId: string | null; email: string | null; capabilities: Capability[]; playerId: string | null; dependantIds: string[] }`; `getSession(db: Db): Promise<Session>`; `hasCapability(s: Session, c: Capability): boolean` (admin implies all); `requireCapability(db, c): Promise<Session>` (throws `DbError('FORBIDDEN')`).
- Integration helpers: `signInAs(persona: 'admin'|'coach'|'scorer'|'shop'|'player'|'guardian'): Promise<Db>`, `anonDb(): Db`, `serviceDb(): Db` (reads URL/keys from `supabase status -o env`).

- [ ] **Step 1:** Write `errors.test.ts`: `every_code_has_message` (loop the 19 codes, `userMessage(c)` non-empty and not equal to the code), `parses_p0001` (`toDbError({code:'P0001', message:'CLUB_SUSPENDED', details:'x'})` → code `CLUB_SUSPENDED`, detail `x`), `maps_42501_to_forbidden`, `unknown_maps_to_unknown_code` (code `UNKNOWN`, generic message).
- [ ] **Step 2:** Write `tests/integration/session.test.ts`: `admin_capabilities` (admin → includes all 4 via `hasCapability`), `scorer_is_not_shop`, `player_has_player_id`, `guardian_has_dependants`, `anon_session_empty`.
- [ ] **Step 3:** Run `npx vitest run --project unit lib/db/__tests__/errors.test.ts` and `npm run db:reset && npx vitest run --project integration` → FAIL (modules missing).
- [ ] **Step 4:** Implement the files above. Lint rule test: `npx eslint tests/lint/admin-import.fixture.ts --no-ignore` must report `no-restricted-imports`.
- [ ] **Step 5:** Re-run both → PASS; `npx eslint --no-ignore tests/lint/admin-import.fixture.ts` → 1 error (expected).
- [ ] **Step 6:** Commit `feat(app): typed Supabase clients, DbError mapping, session capabilities`.

### Task 2: DB additions for the switch-over

**Files:** Create `supabase/migrations/20261202000100_app_switchover.sql`, `supabase/tests/database/120_app_switchover.test.sql`; Modify `supabase/tests/database/000_setup.test.sql` (dummy-args for new write RPCs), `supabase/tests/database/001_meta.test.sql` (anon column-set pin), `lib/database.types.ts` (regenerate).

**Interfaces (produces):**
- `public.create_my_player(first_name text, last_name text, date_of_birth date, phone text default null) returns uuid` — per spec §9a item 2 (adult ≥ 18 else `INVALID_INPUT`; caller has no linked player else `CLAIM_EXISTS`; inactive non-junior player linked to `auth.uid()`; `player_private` email = `auth.email()`; rate limit `create_my_player` 5/hour; `assert_writable()`).
- `public.award_penalty_runs(match_id uuid, to_side team_side, runs int, reason text, session_id uuid) returns void` — lock holder; runs 1–10; adds to `innings.bonus_runs` of `to_side`'s innings (creating it `pending` if needed); recomputes target of a pending chase; `assert_writable()`.
- `public.list_audit_events(table_name text default null, record_id text default null, actor uuid default null, from_ts timestamptz default null, to_ts timestamptz default null, page_size int default 50, before_id bigint default null) returns setof audit_events-shaped rows` — admin only (`FORBIDDEN` otherwise), filters in SQL, ordered by id desc.
- `grant select (opening_striker_id, opening_non_striker_id, opening_bowler_id) on public.innings to anon;`

- [ ] **Step 1:** Tests: `create_my_player_creates_inactive_linked`, `create_my_player_minor_rejected` (`INVALID_INPUT`), `create_my_player_twice_claim_exists`, `create_my_player_suspended`, `award_penalty_adds_bonus_to_side`, `award_penalty_requires_lock_holder`, `award_penalty_updates_pending_target`, `list_audit_events_admin_only`, `list_audit_events_filters_by_table`, `anon_reads_innings_openers`, meta `anon_column_sets_pinned` (exact arrays for `innings` and `ball_events`).
- [ ] **Step 2:** `npx supabase test db supabase/tests/database/120_app_switchover.test.sql` → FAIL.
- [ ] **Step 3:** Implement migration (P1 conventions: INVOKER wrapper → `private.*_impl` DEFINER, `begin_rpc`, grants, dummy args).
- [ ] **Step 4:** `npm run db:test` all PASS; `npm run db:lint` exit 0; `npm run db:types`; `npm run db:reset`.
- [ ] **Step 5:** Commit `feat(db): create_my_player, award_penalty_runs, list_audit_events, anon openers`.

### Task 3: `lib/db/club` and `lib/db/people`

**Files:** Create `lib/db/club.ts`, `lib/db/people.ts`, `tests/integration/club.test.ts`, `tests/integration/people.test.ts`.

**Interfaces (produces):**
- club: `getClubSettings(db, opts?: {withBank?: boolean})` (anon: explicit non-bank columns), `updateClubSettings(db, patch)`, `getEntitlements(db)`, `hasFeature(ent, name: 'professional_scoring'|'analytics'|'shop'|'juniors')`, `listSeasons/createSeason/updateSeason`, `listCompetitions/…`, `listGrounds/…`, `listOpponents/…` (CRUD for each).
- people: `listSquad(db)` (`public_players`), `listPlayersAdmin(db, {status?: 'active'|'pending'|'archived'})`, `createPlayer(db, input)`, `updatePlayer(db, id, patch)`, `setPlayerActive(db, id, active)`, `archivePlayer(db, id)`, `getPlayerPrivate(db, playerId)`, `updatePlayerPrivate(db, playerId, patch)` (RPC `update_my_player_private`), `createMyPlayer(db, input)`, `addDependant(db, input)`, `listMyDependants(db)`, `submitClaim(db, playerId, note?)`, `cancelClaim(db, id)`, `listClaims(db)` (admin), `reviewClaim(db, id, approve, note?)`, `inviteDependantClaim(db, playerId, email)`, `giveConsent(db, playerId, kind, version)`, `withdrawConsent(db, id)`, `listRoles(db)`, `grantRole(db, userId, role)`, `revokeRole(db, userId, role)`.

- [ ] **Step 1:** Tests (as seeded personas): `anon_settings_without_bank`, `member_settings_with_bank`, `coach_cannot_update_settings` (FORBIDDEN/42501 → `DbError` FORBIDDEN), `squad_lists_active_only`, `create_my_player_flow` (new signup via `serviceDb` auth admin create-confirmed user → `createMyPlayer` → appears in `listPlayersAdmin({status:'pending'})` for coach → `setPlayerActive` → appears in `listSquad`), `add_dependant_pending_until_activated`, `claim_submit_and_review`, `grant_revoke_role_admin_only`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(app): club and people data layer`.

### Task 4: `lib/db/cricket` and `lib/db/stats`

**Files:** Create `lib/db/cricket.ts`, `lib/db/stats.ts`, `tests/integration/cricket.test.ts`, `tests/integration/stats.test.ts`; Modify `lib/stats/types.ts` (align to generated view types).

**Interfaces (produces):**
- cricket: `listFixtures(db, {from?, category?})`, `listResults(db, {seasonId?, category?, page?})`, `getMatch(db, id)` (with opponent, ground, competition), `getScorecard(db, matchId)` → `{innings, batting, bowling, players}` from `batting_scorecard`, `bowling_scorecard`, `public_match_players`, `innings` (explicit columns), `getMatchBalls(db, matchId, {page})` (explicit anon-safe columns), `listLiveMatches(db)` (status in `in_progress`,`innings_break` + `live_match_state`), `createFixture(db, input)`, `updateFixture(db, id, patch)`, `deleteFixture(db, id)`, `countWins(db, seasonId?)` (`result_type='win'`), `subscribeMatch(db, matchId, onChange): () => void` (matches/innings/ball_events channels; returns unsubscribe).
- stats: one getter per view (`careerBatting`, `careerBowling`, `careerFielding`, `seasonBatting`, …, `matchups`, `phaseBatting`, `phaseBowling`, `partnerships`, `dismissals`, `scoringIntent`, `bowlingPairs`), each with filters `{playerId?, seasonId?, competitionId?}` and pagination.

- [ ] **Step 1:** Tests: `anon_reads_use_explicit_columns` (anon `getScorecard`/`getMatchBalls`/`listLiveMatches` on the seeded completed match succeed and contain no `commentary` key), `results_lists_seeded_match`, `count_wins_uses_result_type`, `coach_creates_fixture`, `scorer_cannot_create_fixture`, `career_batting_has_seeded_players`, `analytics_empty_when_feature_off` (toggle via `serviceDb`, restore).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(app): cricket and stats data layer`.

### Task 5: `lib/db/availability` and `lib/db/commerce`

**Files:** Create `lib/db/availability.ts`, `lib/db/commerce.ts`, `tests/integration/availability.test.ts`, `tests/integration/commerce.test.ts`; Modify `lib/csv.ts` (guard `\t`, `\r` prefixes; BOM helper) + its unit test.

**Interfaces (produces):**
- availability: `listWindows(db)`, `createWindow(db, input)`, `updateWindow(db, id, patch)`, `getWindowResponses(db, windowId)` (coach), `getMyAvailability(db, windowId)` (own + dependants), `submitAvailability(db, windowId, playerId, status, note?)`, `getSelection(db, matchId)` (coach full; player via `public_selections` + own rows), `saveSelection(db, matchId, picks)`, `announceSelection(db, matchId)`, `confirmSelection(db, matchId, playerId)`, `withdrawSelection(db, matchId, playerId, reason)`, `reliability(db, {seasonId?})`, `membershipStatus(db, playerIds)`.
- commerce: `listProducts(db)` (active), `listProductsAdmin(db)`, `upsertProduct(db, input)`, `deleteProduct(db, id)`, `createOrder(db, items, customer, playerId?)` → `{orderId, reference, guestAccessToken}`, `getOrderByToken(db, token)` → `null | OrderView`, `getMyOrder(db, id)`, `listMyOrders(db)`, `listOrdersAdmin(db, {status?, page})`, `markOrderPaid(db, id, paymentRef)`, `fulfilOrder`, `cancelOrder(db, id, reason)`, `refundOrder(db, id, reason)`, `listMemberships(db, {playerId?})`, `ordersCsvRows(db, {from, to})`.

- [ ] **Step 1:** Tests: `player_submits_availability`, `guardian_submits_for_dependant`, `coach_saves_and_announces`, `player_confirms_selection`, `guest_order_by_token_roundtrip` (anon), `wrong_token_returns_null`, `member_membership_order_then_shop_marks_paid_activates`, `scorer_cannot_list_orders`, `csv_guards_formula_prefixes` (unit).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(app): availability, selection and commerce data layer`.

### Task 6: `lib/db/content`, `lib/db/audit`, `lib/db/admin/accounts`

**Files:** Create `lib/db/content.ts`, `lib/db/audit.ts`, `lib/db/admin/accounts.ts`, `tests/integration/content.test.ts`, `tests/integration/admin-accounts.test.ts`; Modify `lib/supabase/storage.ts` → move into `lib/db/content.ts` upload helpers.

**Interfaces (produces):**
- content: `listArticles(db, {category?, page})` (published), `listArticlesAdmin(db)`, `getArticleBySlug(db, slug)`, `upsertArticle(db, input)` (sanitise via `lib/content/sanitize.ts` before save), `deleteArticle(db, id)`, `listNotifications(db, {page})`, `markNotificationsRead(db, ids)`, `subscribeNotifications(db, userId, onInsert): () => void`, `submitEnquiry(db, input)` (browser), `listEnquiries(db, {status?})`, `updateEnquiryStatus(db, id, status)`, `uploadImage(db, bucket: 'club-assets'|'news-images'|'product-images', file): Promise<string>`.
- audit: `listAuditEvents(db, filters)` (RPC `list_audit_events`).
- admin/accounts (server-only): `listAccounts(userDb: Db): Promise<Account[]>` (verifies admin via `getSession(userDb)`, then admin client `auth.admin.listUsers` paginated + `user_roles`), `inviteUser(userDb, email)`, `deleteAccount(userDb, userId)` (per spec §9a item 6).

- [ ] **Step 1:** Tests: `anon_reads_published_only`, `admin_upserts_article_sanitised` (script tag stripped), `notifications_mark_read_own_only`, `enquiry_rate_limited_after_5` (signed-out client, same IP header), `admin_lists_enquiries`, `audit_events_filter_by_table` (admin), `coach_list_accounts_forbidden`, `admin_invite_and_delete_account` (invite creates user; delete revokes roles first — audit shows admin actor on `user_roles` delete; deleting self → FORBIDDEN).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(app): content, audit and account-admin data layer`.

### Task 7: `lib/db/scoring` and offline queue adapter

**Files:** Create `lib/db/scoring.ts`, `tests/integration/scoring.test.ts`; Modify `lib/offline/queue.ts`, `lib/offline/__tests__/*` (adapt); Delete `lib/scoring-lock.ts` and its tests.

**Interfaces (produces):**
- scoring: `acquireLock(db, matchId, sessionId)`, `renewLock`, `releaseLock`, `requestHandover(db, matchId, toUserId)`, `acceptHandover(db, matchId, sessionId)`, `getScoringStatus(db, matchId)`, `startMatch(db, matchId, homeXi, awayXi, tossWinner, tossDecision)`, `amendMatchSetup(db, matchId, homeXi, awayXi)`, `startInnings(db, matchId, inningsNo, strikerId, nonStrikerId, bowlerId)`, `recordBall(db, ball: BallInput, expectedSequence: number, sessionId): Promise<BallRow>`, `undoLastBall(db, inningsId, sessionId)`, `correctBall(db, ballId, patch, sessionId)`, `endInnings(db, inningsId, reason, sessionId)`, `declareInnings(db, inningsId, sessionId)`, `completeMatch(db, matchId, sessionId)`, `abandonMatch(db, matchId, reason)`, `awardPenaltyRuns(db, matchId, toSide, runs, reason, sessionId)`, `getScorerSessionId(): string` (per-tab `sessionStorage` uuid).
- queue: `enqueueBall({matchId, inningsId, ball, expectedSequence})`, `flushQueue(db, sessionId, hooks: {onRecorded(row), onConflict(currentMax), onLockLost()}): Promise<'done'|'paused'>` — sequential, idempotent replay; pauses on `SEQUENCE_CONFLICT` or `NOT_LOCK_HOLDER`; `pendingCount(matchId)`; annotation merge removed (annotations travel in the ball payload; post-sync annotation uses `correctBall`).

- [ ] **Step 1:** Integration tests (scorer persona, fixture via `tests.seed_upcoming_match`-equivalent created through `lib/db` as coach): `lock_acquire_renew_release`, `second_session_lock_held`, `start_match_and_innings`, `record_ball_replay_idempotent`, `stale_sequence_conflict_maps`, `undo_then_replay_rejected` (`INVALID_BALL`), `award_penalty_runs_updates_total`, `complete_match_sets_result`. Unit (fake-indexeddb + stubbed db): `flush_replays_in_order`, `flush_stops_on_not_lock_holder` (Review Focus 3), `flush_stops_on_sequence_conflict`, `pending_count_tracks_queue`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(app): scoring data layer and offline queue adapter`.

### Task 8: Auth flows, middleware, session provider, nav

**Files:** Modify `middleware.ts` (remove E2E bypass; keep refresh + protected prefixes; add `/admin/mfa`), `app/login/page.tsx` (`next` via `new URL(next, origin)` same-origin), `app/register/page.tsx` (signUp only + check-email state), `app/layout.tsx` (server `getSession` → `SessionProvider`), `components/layout/Nav.tsx` (capability-based admin link; remove Gallery), `components/layout/SessionGuard.tsx`, `app/claim-profile/page.tsx`; Create `app/auth/confirm/route.ts`, `app/forgot-password/page.tsx`, `app/reset-password/page.tsx`, `app/admin/mfa/page.tsx`, `components/layout/SessionProvider.tsx`, `lib/auth/safe-next.ts` + unit test; Redirect `app/admin/profile/claim` → `/claim-profile`.

**Interfaces:** `useSession(): Session` (client); `safeNext(next: string | null, origin: string): string` (default `/dashboard`).

- [ ] **Step 1:** Unit `safe-next.test.ts`: `rejects_protocol_relative` (`//evil.com`), `rejects_backslash` (`/\\evil.com`), `rejects_tab_newline` (`/\t/evil.com`, `/%09/evil.com`), `keeps_path_and_query` (`/admin?x=1`), `default_dashboard`.
- [ ] **Step 2–4:** FAIL → implement → PASS. Pages use `lib/db` only; errors via `userMessage`.
- [ ] **Step 5:** Commit `feat(app): email-confirmed auth, password reset, capability session`.

### Task 9: Public read pages

**Files:** Modify `app/page.tsx`, `components/FixturesContent.tsx`, `components/ResultsContent.tsx`, `components/StatsContent.tsx`, `app/fixtures/*`, `app/results/page.tsx`, `app/results/[id]/page.tsx`, `app/results/[id]/opengraph-image.tsx`, `app/(public)/matches/[id]/page.tsx`, `app/live/page.tsx`, `app/stats/page.tsx`, `app/stats/[id]/page.tsx`, `app/records/page.tsx`, `app/players/[id]/page.tsx`, `app/players/[id]/opengraph-image.tsx`, `app/junior/*`, `app/analytics/page.tsx`, `app/analytics/match/[id]/page.tsx`, `components/analytics/**`, `app/(public)/news/page.tsx`, `app/(public)/news/[slug]/page.tsx`, `app/squad` (if present), `lib/realtime` usage (replace `lib/supabase/realtime.ts` with `subscribeMatch`).

- [ ] **Step 1:** For each page, replace queries with `lib/db` calls; live page per spec §7.7 (statuses, `subscribeMatch`, `visibilitychange` refetch, match overs); homepage wins via `countWins`; stats/analytics never aggregate raw balls (wagon wheel/pitch map fetch per-match balls paginated); results page uses `lib/content/sanitize.ts` (P2-29); dismissal text from view; ball text from `lib/cricket/commentary.ts` on structured fields; OG images use club settings name.
- [ ] **Step 2:** Verify: `npx tsc --noEmit` shows no errors in these files; `npm run dev` + manually load each route as anon against seeded DB (record in report); unit tests touching these components pass.
- [ ] **Step 3:** Commit `feat(app): public pages on new schema`.

### Task 10: Member pages

**Files:** Modify `app/dashboard/page.tsx`, `app/dashboard/layout.tsx`, `app/dashboard/PlayerProvider.tsx` (replace with `useSession`), `app/dashboard/family/page.tsx` (add child → pending state; invite claim), `app/dashboard/players/page.tsx`, `app/notifications/page.tsx` (fix Realtime cleanup P2-16), `components/layout/NotificationBell.tsx`, `app/availability/[windowId]/page.tsx`, `app/selection/[matchId]/page.tsx`; Create dashboard "Create my player profile" card (calls `createMyPlayer`; hidden when player linked or claim pending).

- [ ] **Step 1:** Implement with `lib/db`; subscriptions return cleanup synchronously; billing banner component `components/layout/ClubStatusBanner.tsx` (past_due → admins only; suspended → everyone, read-only note).
- [ ] **Step 2:** Verify tsc clean for these files; manual run as player and guardian (record in report).
- [ ] **Step 3:** Commit `feat(app): member pages, profile creation, notifications`.

### Task 11: Shop, membership, order confirmation, contact

**Files:** Modify `app/(public)/shop/page.tsx`, `app/(public)/membership/*`, `app/(public)/shop/order/[id]/page.tsx`, `app/(public)/membership/order/[id]/page.tsx`, `app/contact/page.tsx`; Create `app/order/page.tsx` (guest `?token=` view, browser `getOrderByToken`).

- [ ] **Step 1:** Checkout: browser `createOrder`; signed-in → `/shop/order/[id]` (server, user session); guest → `/order?token=…` (token kept only in URL fragment-free query, never logged); membership requires sign-in and player choice (own + dependants via `listMyDependants`); bank details from settings; product tier from `products.membership_tier` (no name matching). Contact: browser `submitEnquiry` with hidden honeypot field (non-empty → do not submit, show success); club email from settings.
- [ ] **Step 2:** Verify tsc clean; manual guest + member checkout (record).
- [ ] **Step 3:** Commit `feat(app): shop, membership, order confirmation and contact on new schema`.

### Task 12: Admin shell, gating, club & people sections, new admin pages

**Files:** Modify `app/admin/layout.tsx` (any capability; nav filtered), `app/admin/settings/page.tsx` (no plan UI; entitlements read-only display), `app/admin/setup/page.tsx`, `app/admin/seasons/page.tsx`, `app/admin/competitions/page.tsx`, `app/admin/grounds/page.tsx`, `app/admin/opponents/page.tsx`, `app/admin/players/page.tsx` (pending approval tab), `app/admin/users/page.tsx` (accounts via server actions, roles, claims review), `app/admin/news/page.tsx`, `app/admin/news/[id]/page.tsx` + `components/admin/ArticleEditor.tsx` ("Generate from match" using `lib/cricket/reportGenerator.ts`); Create `app/admin/audit/page.tsx`, `app/admin/enquiries/page.tsx`, `app/admin/users/actions.ts` (server actions → `lib/db/admin/accounts`), `lib/auth/sections.ts` (section → capability map) + unit test; per-section `layout.tsx` guards (`requireCapability` → `notFound()`).

- [ ] **Step 1:** Unit `sections.test.ts`: `admin_sees_all`, `coach_sections`, `scorer_only_scoring`, `shop_only_orders_products`.
- [ ] **Step 2–4:** FAIL → implement → PASS; tsc clean for these files.
- [ ] **Step 5:** Commit `feat(app): capability-gated admin with audit, enquiries and approvals`.

### Task 13: Admin matches, availability, selection, orders, products

**Files:** Modify `app/admin/matches/page.tsx`, `app/admin/matches/new/page.tsx`, `app/admin/matches/[id]/select/page.tsx` (coach `saveSelection`/`announceSelection`; membership status + override reason when required), `app/admin/availability/page.tsx`, `app/admin/availability/[id]/page.tsx`, `app/admin/orders/page.tsx` (transitions via RPCs; export link), `app/admin/products/page.tsx` (uploads to `product-images`), `app/api/orders/export/route.ts` (user session, `requireCapability('shop')`, `ordersCsvRows`, BOM, `text/csv; charset=utf-8`).

- [ ] **Step 1:** Implement; remove `alert/confirm` only where touched (replace with inline messages); errors via `userMessage`.
- [ ] **Step 2:** Verify tsc clean; manual coach + shop flows (record).
- [ ] **Step 3:** Commit `feat(app): admin fixtures, availability, selection and shop on new schema`.

### Task 14: Scorer on the new RPCs

**Files:** Modify `app/admin/matches/[id]/score/page.tsx`, `components/scorer/ScorerShell.tsx`, `SetupBccXi.tsx`, `SetupOppXi.tsx`, `CaptainKeeperSetup.tsx`, `InningsBreakFlow.tsx`, `HandoverModal.tsx`, `PenaltyModal.tsx`, `CorrectBallModal.tsx`, `UndoButton.tsx`, `professional/BallAnnotationPanel.tsx`, `components/scorer/__tests__/*` (adapt).

- [ ] **Step 1:** Per spec §7.6: lock lifecycle (acquire on mount, 30 s renew, release on `pagehide`, read-only on `LOCK_HELD`/`NOT_LOCK_HOLDER` with holder name + request handover), setup phases end in `startMatch` then `startInnings`, ball submit via `recordBall` (optimistic row replaced by server row), queue via Task 7 hooks with a visible "N unsynced / needs attention" chip, undo/correct online-only (disabled offline with explanation), end/declare/complete/abandon via RPCs, penalty modal "to fielding side" → `awardPenaltyRuns`, annotations in ball payload (gated by `hasFeature('professional_scoring')`) and post-sync via `correctBall`.
- [ ] **Step 2:** Adapt unit tests: `ScorerShell.reload.test.tsx` and component tests stub `lib/db/scoring` (pure UI behaviour); add `locks_on_mount_releases_on_pagehide`, `read_only_when_lock_held`.
- [ ] **Step 3:** Run `npx vitest run --project unit components/scorer` → PASS; tsc clean for scorer files.
- [ ] **Step 4:** Commit `feat(app): scorer on lock-checked scoring RPCs`.

### Task 15: Remove retired code; compile and lint clean

**Files:** Delete `app/api/admin/*`, `app/api/auth/register`, `app/api/cron/*`, `app/api/dependents/*`, `app/api/on-selection-announced`, `app/api/orders/route.ts`, `app/api/orders/[id]/confirm`, `app/api/products/*`, `app/api/match-report/*`, `app/dashboard/new-match` (legacy `opposition`), `lib/supabase.ts`, `lib/supabase-server.ts`, `lib/queries.ts`, `lib/supabase/client.ts`, `lib/supabase/realtime.ts`, `lib/club-config.ts` (replaced by `lib/db/club`), `components/DemoBanner.tsx` (if demo-only); Modify `vercel.json` (remove crons); Create `lib/__tests__/no-hardcoded-club.test.ts`.

- [ ] **Step 1:** Write `no-hardcoded-club.test.ts`: greps `app/`, `components/`, `lib/` (excluding `__tests__`) for `/Bedfordview|BCC-/` → expects zero hits. Run → FAIL (lists hits).
- [ ] **Step 2:** Move remaining strings to club settings; delete retired files.
- [ ] **Step 3:** `npx tsc --noEmit` → 0 errors (including test files: add `vitest/globals` types, fix SVG element types in `WagonWheelPicker.test.tsx`); `npm run lint` → 0 errors; `npx vitest run --project unit` → PASS; `npm run build` → success.
- [ ] **Step 4:** Commit `chore(app): remove retired routes and legacy clients; compile and lint clean`.

### Task 16: E2E against the real database, CI, docs

**Files:** Delete `tests/e2e/helpers/supabase-mock.ts`; Rewrite `tests/e2e/auth.setup.ts` (log in each persona, save `tests/e2e/.auth/<persona>.json`), all specs in `tests/e2e/` as journeys (merge/delete obsolete ones); Modify `playwright.config.ts` (remove `E2E_AUTH_BYPASS_ENABLED`; projects per persona storageState; mutating specs `workers: 1`), `.github/workflows/ci.yml` (integration + e2e jobs start Supabase, `db reset`, build), `CLAUDE.md`, `README.md`, `docs/production-readiness.md` (P2 statuses).

- [ ] **Step 1:** Specs (each journey creates its own fixtures via `lib/db` in `beforeAll` where it mutates): `public_routes_as_anon` (every public route 200 + key content, Review Focus 1), `hidden_juniors_not_rendered_for_anon` (Review Focus 5), `register_confirm_and_create_profile` (Inbucket link), `password_reset_via_inbucket`, `guardian_adds_child_pending_then_coach_approves`, `availability_selection_confirm`, `guest_checkout_token_page_shows_bank`, `member_membership_paid_by_shop`, `contact_form_reaches_admin_enquiries`, `admin_sections_gated_per_capability`, `scorer_full_match` (setup → balls → end innings → complete; scorecard updates), `scorer_lock_takeover` (Review Focus 3, two browser contexts), `scorer_offline_flush` (context offline → balls queued → online → synced), `live_page_follows_second_innings`, `suspended_club_read_only` (Review Focus 4; set via `serviceDb`, restore), `claims_review`.
- [ ] **Step 2:** `npm run db:reset && npx playwright test` → all PASS (record counts); `npm run test:integration` PASS; `npx vitest run --project unit` PASS; `npm run db:test` PASS (then `npm run db:reset`).
- [ ] **Step 3:** Update docs and tracker: P2-1, P2-4, P2-5, P2-6, P2-10, P2-11, P2-12, P2-13, P2-15, P2-16, P2-17, P2-24, P2-26, P2-27, P2-28, P2-29, P2-30, P2-34 (nav), P2-38 → Done with commit refs; P0-3 Done if lint/tsc clean; P3-1 progress note.
- [ ] **Step 4:** Commit `test(app): e2e against real database; CI; docs`.
