# Database Foundation (P1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 37 patch migrations with a fresh, least-privilege, fully audited Supabase schema, proven by a pgTAP role-matrix test suite running in CI.

**Architecture:** 11 domain-ordered migrations under the Supabase CLI. Tables and `security_invoker` views live in `public`; all privileged logic is `SECURITY DEFINER` in a non-exposed `private` schema behind thin `SECURITY INVOKER` `public` RPC wrappers; an `audit` schema holds an append-only, trigger-fed log. Workflows (scoring, selection, commerce, claims) are RPC-only state machines; billing status and plan features are enforced in the database.

**Tech Stack:** Supabase CLI (npm `supabase` dev dependency, Docker), Postgres 17, pgTAP (`supabase test db`), Splinter (`supabase db lint`), pg_cron, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-01-database-foundation-design.md` (read §7 and §7.11–7.13 before any task). Tracker: `docs/production-readiness.md`.

## Global Constraints

- Work on branch `p1-database-foundation`; P2 (app) lands on the same branch before merge to `main`. The Next.js app is **expected to be broken** against this schema until P2 — do not modify app code in this plan except `lib/database.types.ts` and `package.json`.
- Migrations: `supabase/migrations/20261201000NNN_<name>.sql`, NNN = 100, 200 … 1100 in spec §7.3 order. No `DROP … CASCADE`, no destructive statements, no `IF NOT EXISTS` papering over ordering.
- Every `SECURITY DEFINER` function: in schema `private` or `audit` only, `SET search_path = ''`, fully-qualified names, first statement re-checks identity/capability. `public` RPCs are `SECURITY INVOKER` wrappers.
- `ALTER DEFAULT PRIVILEGES` revokes all from `PUBLIC, anon, authenticated` on tables, sequences, functions in `public`, `private`, `audit`; every grant explicit.
- Policies: explicit `TO anon` / `TO authenticated`; use `(select auth.uid())`, `(select private.has_capability('x'))`, `(select private.club_writable())`.
- Types: `timestamptz`, money in integer cents, `uuid` PK `default gen_random_uuid()`, `NOT NULL` by default, every FK indexed with explicit `ON DELETE`.
- RPC errors: `RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = '<CODE>', DETAIL = '<human text>'`. Codes used across tasks: `NOT_AUTHENTICATED`, `FORBIDDEN`, `CLUB_SUSPENDED`, `FEATURE_DISABLED`, `RATE_LIMITED`, `NOT_FOUND`, `INVALID_INPUT`, `LAST_ADMIN`, `INVALID_TRANSITION`, `DEADLINE_PASSED`, `NOT_LOCK_HOLDER`, `LOCK_HELD`, `SEQUENCE_CONFLICT`, `INNINGS_NOT_IN_PROGRESS`, `INVALID_BALL`, `MATCH_STARTED`, `MATCH_COMPLETED`, `MEMBERSHIP_REQUIRED`, `CLAIM_EXISTS`.
- Capabilities: `admin`, `coach`, `scorer`, `shop`; admin implies all; no hierarchy. `admin`/`shop` require `aal2` when `club_settings.require_admin_mfa` (column default `false`).
- Billing: `trial|active|past_due` writable; `suspended` read-only except `mark_notifications_read`, consent withdrawal, auth, audit/operator paths.
- Junior public display modes: `full | first_name_initial | hidden`, default `first_name_initial`.
- Order reference: `<club_settings.order_ref_prefix>-<YYYY>-<NNNNN>` (5-digit zero-padded sequence).
- Guest order token: 32 random bytes base64url, stored as sha256 hex.
- Audit retention defaults: 7 years (`orders`, `order_items`, `memberships`, `products`), 2 years otherwise.
- Every test file: `supabase/tests/database/<NNN>_<topic>.test.sql`, wrapped in `begin; … select * from finish(); rollback;` except `000_setup`.

## Review Focus

1. **Junior names leaking through a join** — any anon-readable view or RPC that touches `players` must go through `public_players`; pinned by the meta-test in Task 14 scanning view definitions.
2. **Replay of an offline ball after an undo or correction** — `record_ball` with an already-used `id` must return the existing row, never re-insert or resurrect; pinned in Task 9.
3. **Two devices racing to score** — concurrent `record_ball` with the same `expected_sequence` must yield exactly one success and one `SEQUENCE_CONFLICT`; pinned in Task 9.
4. **Suspended club calling a write path someone forgot** — meta-test in Task 14 calls every `public` RPC with a write side-effect while suspended and expects `CLUB_SUSPENDED` (allowlist excepted).
5. **Service-role/cron writes with no actor context** — audit rows must still be written as `system`/`unknown`, and every cron job body must set `app.source`; pinned in Task 13.

---

### Task 1: Tooling, scaffold, test harness, CI

**Files:**
- Modify: `package.json` (devDependency `supabase`, scripts `db:start`, `db:reset`, `db:test`, `db:lint`, `db:types`)
- Create: `supabase/config.toml`
- Delete: `supabase/migrations/*` (all 001–037), `supabase-setup.sql`, `schema.sql`, `supabase/functions/{validate-ball,refresh-stats,on-order-paid,on-availability-window-created,on-match-completed,on-selection-announced,availability-deadline-reminder}`
- Create: `supabase/tests/database/000_setup.test.sql`, `supabase/tests/database/001_meta.test.sql`
- Create: `.github/workflows/db.yml`
- Modify: `.env.local.example` (P0-1: replace `WEBHOOK_SECRET` value with `replace-me`; remove `CRON_SECRET` value if real)

**Interfaces:**
- Produces (schema `tests`, persisted by `000_setup`, used by every later test):
  - `tests.create_user(identifier text, email text default null) returns uuid`
  - `tests.user_id(identifier text) returns uuid`
  - `tests.authenticate_as(identifier text, aal text default 'aal1')` — sets `role authenticated`, `request.jwt.claims` (`sub`, `email`, `role`, `aal`)
  - `tests.authenticate_as_anon()`, `tests.authenticate_as_service_role()`, `tests.clear_authentication()`
  - `tests.set_client_ip(ip text)` — sets `request.headers` `{"x-client-ip": ip}`
  - `tests.expect_error(sql text, code text)` → wraps `throws_ok(sql, 'P0001', code)`
- Produces (personas, added incrementally by the task that introduces the needed tables): `tests.make_persona(kind text) returns uuid` with kinds `player`, `other_player`, `guardian`, `scorer`, `coach`, `shop`, `admin`, `admin_without_mfa`.

- [ ] **Step 1:** `git checkout -b p1-database-foundation`; `npm i -D supabase@latest`; `npx supabase init` (keep existing `supabase/functions` dir). Add scripts: `"db:start": "supabase start"`, `"db:reset": "supabase db reset"`, `"db:test": "supabase test db"`, `"db:lint": "supabase db lint --level warning --fail-on warning"`, `"db:types": "supabase gen types typescript --local > lib/database.types.ts"`.
- [ ] **Step 2:** In `config.toml` set: `[auth] enable_signup = true`, `minimum_password_length = 10`, `password_requirements = "lower_upper_letters_digits"`, `[auth.email] enable_confirmations = true`, `secure_password_change = true`, `[auth.mfa.totp] enroll_enabled = true, verify_enabled = true`, `[db] major_version = 17`, `[api] schemas = ["public","graphql_public"]` (must NOT include `private` or `audit`).
- [ ] **Step 3:** Delete the old migrations, SQL files and retired edge functions listed above; scrub `.env.local.example`.
- [ ] **Step 4:** Write `000_setup.test.sql`: `create extension if not exists pgtap`, `create schema tests`, the helper functions above (no `begin/rollback`), ending `select plan(1); select ok(true, 'test helpers installed'); select * from finish();`.
- [ ] **Step 5:** Write `001_meta.test.sql` with these assertions (they pass vacuously now and become the guard rails later):
  - `rls_enabled_on_all_public_tables`: `select is((select count(*) from pg_tables where schemaname='public' and not rowsecurity), 0::bigint)`
  - `no_permissive_true_write_policies`: zero rows in `pg_policies` where `schemaname='public' and cmd <> 'SELECT' and (qual = 'true' or with_check = 'true')`
  - `no_security_definer_in_public`: zero `pg_proc` in namespace `public` with `prosecdef`
  - `definer_functions_pin_search_path`: zero `prosecdef` functions in `private`/`audit` whose `proconfig` lacks `search_path=""`
  - `all_public_views_security_invoker`: zero views in `public` without `security_invoker=true` in `reloptions`
  - `every_fk_indexed`: zero FKs in `public` whose leading column has no index
  - `anon_cannot_execute_private_except_allowlist`: `has_function_privilege('anon', oid, 'execute')` false for every `private` function not in the array `tests.anon_private_allowlist()` (start empty; tasks append names)
- [ ] **Step 6:** Run `npm run db:start && npm run db:reset && npm run db:test`. Expected: `000_setup` and `001_meta` PASS.
- [ ] **Step 7:** Write `.github/workflows/db.yml`: on PR/push → checkout, `supabase/setup-cli@v1`, `supabase start`, `supabase db reset`, `supabase test db`, `npm run db:lint`, `supabase gen types typescript --local > /tmp/t.ts && diff -u lib/database.types.ts /tmp/t.ts`.
- [ ] **Step 8:** Commit `chore(db): scaffold Supabase CLI project, test harness and CI; remove legacy migrations`.

### Task 2: Foundation migration

**Files:**
- Create: `supabase/migrations/20261201000100_foundation.sql`
- Test: `supabase/tests/database/010_foundation.test.sql`

**Interfaces:**
- Produces: schemas `private`, `audit`; enums `match_status ('upcoming','in_progress','innings_break','completed','abandoned','cancelled')`, `innings_status ('pending','in_progress','completed','declared')`, `extras_type ('wide','no_ball','bye','leg_bye','penalty')`, `dismissal_type` (11 values as old `001`), `competition_type ('league','cup','friendly','tour')`, `toss_decision`, `team_side`, `match_result_type ('win','loss','tie','no_result','abandoned','draw')`, `capability ('admin','coach','scorer','shop')`.
- Produces: `private.set_updated_at() trigger`, `private.set_created_by() trigger` (sets `created_by = auth.uid()`), `private.raise_error(code text, detail text) returns void`, `private.begin_rpc(name text) returns void` (sets `app.source = 'rpc:' || name` locally — **every `private` RPC implementation in Tasks 3–15 calls this as its first statement**; cron job bodies call `set_config('app.source', 'cron:<jobname>', true)`), `private.rate_limits(key text, window_start timestamptz, count int, PK(key, window_start))`, `private.check_rate_limit(bucket text, max_per_window int, window interval) returns void` (key = bucket || client IP from `request.headers->>'x-client-ip'` else `'global'`; raises `RATE_LIMITED`).

- [ ] **Step 1: Write failing tests** in `010_foundation.test.sql`: `has_schema('private')`, `has_schema('audit')`, `has_enum('public','capability')` with `enum_has_labels(... array['admin','coach','scorer','shop'])`, `rate_limit_blocks_after_max` (call `private.check_rate_limit('t', 2, '1 minute')` twice OK via `lives_ok`, third `tests.expect_error(..., 'RATE_LIMITED')`), `rate_limit_keys_by_ip` (different `tests.set_client_ip` gets fresh budget), `anon_has_no_default_table_privs` (create temp table in public as postgres → `ok(not has_table_privilege('anon', ..., 'select'))`).
- [ ] **Step 2:** `npm run db:reset && npx supabase test db supabase/tests/database/010_foundation.test.sql` → FAIL (schemas missing).
- [ ] **Step 3:** Implement the migration: extensions `pgcrypto`, `pg_cron`; schemas; `ALTER DEFAULT PRIVILEGES` revokes (Global Constraints); `GRANT USAGE ON SCHEMA private TO anon, authenticated`; enums; helpers above.
- [ ] **Step 4:** Re-run → PASS; run full `npm run db:test` → PASS.
- [ ] **Step 5:** Commit `feat(db): foundation schemas, privileges, enums, helpers`.

### Task 3: Club configuration, entitlements, billing enforcement, reference data

**Files:**
- Create: `supabase/migrations/20261201000200_club.sql`
- Test: `supabase/tests/database/020_club.test.sql`

**Interfaces:**
- Produces tables: `club_settings` (singleton `id boolean PK default true CHECK (id)`; columns per spec §7.4 incl. `order_ref_prefix text not null default 'CLUB'`, `timezone default 'Africa/Johannesburg'`, `currency default 'ZAR'`, `junior_display text default 'first_name_initial'`, `default_xi_size int default 11`, `require_admin_mfa bool default false`, `require_membership_for_selection bool default false`, `audit_retention_years jsonb default '{"commerce":7,"default":2}'`); `club_entitlements` (singleton: `plan text`, `features jsonb default '{}'`, `billing_status text default 'trial' CHECK in (trial,active,past_due,suspended)`, `trial_ends_at`, `grace_ends_at`); `seasons`, `competitions` (with `category senior|junior`, `overs_per_innings`, `max_overs_per_bowler`, `xi_size`, `last_man_stands`), `grounds`, `opponents`.
- Produces: `private.club_writable() returns boolean STABLE`, `private.feature_enabled(name text) returns boolean STABLE`, `private.assert_writable(feature text default null) returns void` (raises `CLUB_SUSPENDED` / `FEATURE_DISABLED`), `private.bootstrap_club(settings jsonb, admin_user_id uuid) returns void` (service_role only; the role grant part is completed in Task 4), cron job `billing-suspend-after-grace` daily `15 0 * * *` → sets `suspended` where `billing_status='past_due' and grace_ends_at < now()`, `SET LOCAL app.source = 'cron:billing_suspend'`.

- [ ] **Step 1: Write failing tests** (personas `admin`, `player` from Task 4 are not available yet — use `tests.create_user` + direct `user_roles` insert is also not yet available, so test these with `authenticate_as_anon`, plain `authenticated` user, and `service_role`; admin-write cases are added in Task 4 Step 1):
  - `anon_reads_club_settings`, `anon_cannot_read_entitlements`, `authenticated_reads_entitlements`
  - `authenticated_cannot_update_entitlements` (`throws_ok` 42501), `service_role_updates_entitlements`
  - `club_writable_false_when_suspended`, `assert_writable_raises_club_suspended`, `assert_writable_raises_feature_disabled` for `features = '{"shop":false}'`, `feature_enabled_true_when_key_true`
  - `suspend_cron_registered`: `select isnt((select jobid from cron.job where jobname='billing-suspend-after-grace'), null)`
  - `bootstrap_rejects_unknown_user`: `throws_ok($$select private.bootstrap_club('{}', gen_random_uuid())$$, 'P0001', 'NOT_FOUND')`
  - `settings_logo_must_be_https`: update with `logo_url='javascript:x'` → `throws_ok` 23514
- [ ] **Step 2:** Run the file → FAIL.
- [ ] **Step 3:** Implement the migration. RLS: `club_settings` SELECT `TO anon, authenticated using (true)`; `club_entitlements` SELECT `TO authenticated`; no write policies on entitlements, no grants beyond `service_role`. Reference tables: SELECT public; write policies added in Task 4 once `has_capability` exists — create them there, not here. Insert the default singleton rows.
- [ ] **Step 4:** Run file → PASS; full suite → PASS.
- [ ] **Step 5:** Commit `feat(db): club settings, operator entitlements, billing enforcement`.

### Task 4: Identity & capabilities

**Files:**
- Create: `supabase/migrations/20261201000300_people.sql` (this task writes the capabilities half)
- Test: `supabase/tests/database/030_capabilities.test.sql`
- Modify: `supabase/tests/database/000_setup.test.sql` (add `tests.make_persona` for `scorer`, `coach`, `shop`, `admin`, `admin_without_mfa`; admin/shop personas authenticate with `aal2` by default)

**Interfaces:**
- Produces: `user_roles(user_id uuid FK auth.users ON DELETE CASCADE, role capability, granted_by uuid, granted_at, PK(user_id, role))`; `private.has_capability(role capability) returns boolean STABLE` (admin implies all; aal2 required for admin/shop when `require_admin_mfa`); `public.grant_role(user_id uuid, role capability)`, `public.revoke_role(user_id uuid, role capability)` (admin only, `assert_writable()`); trigger `private.protect_last_admin()`; `private.my_roles() returns capability[] STABLE` (raw rows, ignores MFA — used by audit); `public.my_capabilities() returns capability[]` (effective, MFA applied).
- Adds to `bootstrap_club`: insert `admin` row for `admin_user_id`.
- Adds write policies on `seasons`, `grounds`, `opponents` (admin), `competitions` (admin, coach) using `club_writable()`.

- [ ] **Step 1: Write failing tests:**
  - `scorer_is_not_shop`: as scorer, `ok(not private.has_capability('shop'))` (regression for P1-2)
  - `coach_is_not_scorer`, `admin_implies_all` (loop over 4 values)
  - `mfa_required_for_admin_when_flag_on`: set flag true; as `admin_without_mfa` → `has_capability('admin')` false; as `admin` (aal2) → true; coach with aal1 → true
  - `player_cannot_insert_user_roles` → 42501; `player_cannot_call_grant_role` → `FORBIDDEN`
  - `admin_grants_and_revokes_role`; `cannot_revoke_last_admin` → `LAST_ADMIN`
  - `has_capability_takes_no_user_arg`: `hasnt_function('private','has_capability', array['uuid','text'])`
  - `users_read_only_own_roles`: as scorer, `select count(*) from user_roles` = 1
  - `grant_role_blocked_when_suspended` → `CLUB_SUSPENDED`
  - `bootstrap_grants_admin`
  - `admin_writes_seasons`, `coach_writes_competitions`, `coach_cannot_write_seasons` (0 rows / 42501)
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; extend `tests.make_persona`.
- [ ] **Step 4:** Run → PASS; full suite → PASS.
- [ ] **Step 5:** Commit `feat(db): independent capabilities with MFA gate and last-admin protection`.

### Task 5: Players, private details, guardians, consents

**Files:**
- Modify: `supabase/migrations/20261201000300_people.sql` (append)
- Test: `supabase/tests/database/031_players.test.sql`
- Modify: `000_setup.test.sql` (personas `player`, `other_player`, `guardian` — guardian owns an unclaimed junior `tests.user_id('junior')` player)

**Interfaces:**
- Produces: `players(id, user_id uuid unique null FK auth.users ON DELETE SET NULL, first_name, last_name, is_junior bool, batting_style, bowling_style, playing_role, jersey_number, is_active, archived_at, created_at, updated_at)`; view `public_players(id, display_name, is_junior, playing_role, batting_style, bowling_style, jersey_number, is_active)` applying `junior_display` (hidden juniors excluded); `player_private(player_id PK FK players ON DELETE CASCADE, email, phone, date_of_birth, emergency_contact_name, emergency_contact_phone, medical_notes)`; `player_guardians(guardian_user_id, player_id, relationship CHECK parent|guardian|other, PK both)`; `consents(id, subject_player_id, given_by_user_id, kind CHECK privacy_notice|guardian_consent|photo|marketing, version text, given_at, withdrawn_at)`.
- Produces: `private.current_player_id() returns uuid STABLE`, `private.guardian_player_ids() returns setof uuid` (read scope), `private.actable_player_ids() returns setof uuid` (own + unclaimed dependants), `public.add_dependant(first_name text, last_name text, date_of_birth date, relationship text) returns uuid` (feature `juniors`), `public.update_my_player_private(player_id uuid, patch jsonb)`, `public.give_consent(player_id uuid, kind text, version text)`, `public.withdraw_consent(consent_id uuid)` (allowed while suspended).
- Direct writes: `players` insert/update admin & coach (non-`user_id` columns; `user_id` only via claims RPC — column-level grant excludes it); delete: none (archive instead).

- [ ] **Step 1: Write failing tests:**
  - `anon_cannot_select_players_table` (42501), `anon_reads_public_players`
  - `junior_shown_as_first_name_initial`: junior "Sam Smith" → `display_name = 'Sam S.'`; with `junior_display='hidden'` → absent; `'full'` → `'Sam Smith'`
  - `other_player_cannot_read_private` (0 rows), `player_reads_own_private`, `guardian_reads_dependant_private`, `coach_reads_private`, `scorer_cannot_read_private`, `shop_cannot_read_private`
  - `guardian_edits_unclaimed_dependant`, `guardian_cannot_edit_claimed_dependant` (after setting junior `user_id`)
  - `scorer_cannot_update_players` (0 rows), `coach_cannot_set_user_id` (42501)
  - `add_dependant_creates_guardian_link`; `add_dependant_requires_juniors_feature` → `FEATURE_DISABLED`
  - `withdraw_consent_allowed_when_suspended`; `give_consent_only_for_actable_players` → `FORBIDDEN`
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; full suite → PASS.
- [ ] **Step 5:** Commit `feat(db): split public/private player data, guardians, consents`.

### Task 6: Profile claims

**Files:**
- Modify: `supabase/migrations/20261201000300_people.sql` (append)
- Test: `supabase/tests/database/032_claims.test.sql`

**Interfaces:**
- Produces: `player_claims(id, player_id, user_id, claimant_email, status CHECK pending|approved|rejected|cancelled, reviewed_by, reviewed_at, note, created_at)` with partial unique `(player_id) where status='pending'`; `public.submit_claim(player_id uuid, note text) returns uuid`; `public.cancel_claim(claim_id uuid)`; `public.review_claim(claim_id uuid, approve boolean, note text)` (admin; on approve sets `players.user_id`, raises `CLAIM_EXISTS` if already claimed; inserts notification once Task 12 exists — leave a call to `private.notify(...)` stub created here as no-op and replaced in Task 12).
- Produces: `private.notify(user_id uuid, type text, title text, body text, data jsonb, idempotency_key text) returns void` (stub).

- [ ] **Step 1: Write failing tests:** `claim_forced_pending` (no way to pass status — function signature has none; direct insert 42501); `claimant_email_from_auth` equals JWT email; `non_guardian_cannot_claim_junior` → `FORBIDDEN`; `guardian_can_claim_junior_on_behalf_rejected` (guardians use dependant tools, claim only for self) → `FORBIDDEN`; `second_pending_claim` → `CLAIM_EXISTS`; `owner_cancels_pending`; `admin_approve_links_user`; `approve_already_claimed` → `CLAIM_EXISTS`; `player_cannot_review` → `FORBIDDEN`.
- [ ] **Step 2–4:** FAIL → implement → PASS (file and full suite).
- [ ] **Step 5:** Commit `feat(db): claim workflow RPCs`.

### Task 7: Cricket tables, integrity constraints, shared rule functions

**Files:**
- Create: `supabase/migrations/20261201000400_cricket.sql`
- Create: `supabase/tests/fixtures/cricket_rules.json` (shared with P2's vitest parity test)
- Test: `supabase/tests/database/040_cricket_rules.test.sql`

**Interfaces:**
- Produces tables per spec §7.4: `matches` (fixture fields + `status match_status`, `scoring_mode`, `overs_per_innings`, `xi_size`, `last_man_stands`, `max_overs_per_bowler`, toss fields, `result_type`, `winning_side`, `margin_runs`, `margin_wickets`, `result_text`, `availability_window_id` nullable FK added in Task 10); `match_players`; `innings` (incl. `target`, `bonus_runs`, `is_dls`, `end_reason`); `ball_events` (client `id`, `sequence_number`, `over_number`, `ball_in_over`, `batter_id`, `non_striker_id`, `bowler_id`, `runs_off_bat`, `extras_type`, `extras_runs`, `noball_runs_type` CHECK `bat|bye|leg_bye` null unless no_ball, `is_boundary_four`, `is_boundary_six`, `dismissal_type`, `dismissed_player_id`, `fielder_id`, `fielder_substitute_name`, `is_non_delivery boolean`, Tier-2 columns as old `030`, `commentary`, `created_at`) with `UNIQUE(innings_id, sequence_number)` and CHECKs from old `037` made VALID plus: batter ≠ non_striker, `runs_off_bat between 0 and 7`, `extras_runs between 0 and 7`, `extras_runs > 0 ⇒ extras_type not null`, wide ⇒ `runs_off_bat = 0`, penalty ⇒ `is_non_delivery`.
- Composite FK so `ball_events (innings_id, match_id)` references `innings (id, match_id)`.
- Produces pure SQL functions (IMMUTABLE, `private`, executable by anon/authenticated for views): `private.is_legal_delivery(extras_type, is_non_delivery) returns bool`, `private.counts_as_ball_faced(extras_type, is_non_delivery)`, `private.is_bowler_wicket(dismissal_type)`, `private.is_team_wicket(dismissal_type)` (false for `retired_hurt`), `private.bowler_runs(...)`, `private.breaks_maiden(...)` (bat runs, wides, no-balls only — not byes/leg-byes, per MCC Laws).
- RLS: SELECT public on all four tables; **no** write grants to `authenticated` on `match_players`, `innings`, `ball_events`, or `matches` result/status columns; `matches` fixture columns insert/update for admin/coach while `status='upcoming'` and `club_writable()`; delete admin while upcoming.

- [ ] **Step 1: Write fixtures** `cricket_rules.json`: array of `{name, extras_type, is_non_delivery, dismissal_type, runs_off_bat, extras_runs, noball_runs_type, expect: {legal, ball_faced, team_wicket, bowler_runs, breaks_maiden}}` — must include: dot, single, wide+0, wide+2, no_ball+4 bat, no_ball+2 byes, bye+1, leg_bye+4, penalty 5 (non-delivery: legal false, ball_faced false), retired_hurt (non-delivery, team_wicket false), retired_out (team_wicket true, bowler wicket false), run_out off wide.
- [ ] **Step 2: Write failing tests:** for each fixture row (embedded in the SQL test as a `VALUES` list mirroring the JSON — keep the names identical), assert each function's result; plus constraint tests `batter_equals_non_striker_rejected` (23514), `ball_innings_match_mismatch_rejected` (23503), `wide_with_bat_runs_rejected`, `caught_without_fielder_rejected`; RLS tests `anon_reads_ball_events`, `scorer_cannot_insert_ball_directly` (42501), `coach_creates_upcoming_fixture`, `coach_cannot_edit_completed_match` (0 rows), `scorer_cannot_create_fixture`.
- [ ] **Step 3–5:** FAIL → implement → PASS (file + full suite).
- [ ] **Step 6:** Commit `feat(db): cricket schema with enforced integrity and shared rule functions`.

### Task 8: Scoring sessions & match setup

**Files:**
- Create: `supabase/migrations/20261201000500_scoring.sql` (first half)
- Test: `supabase/tests/database/050_scoring_lock.test.sql`, `051_match_setup.test.sql`

**Interfaces:**
- Produces: `private.scoring_sessions(match_id PK, holder_user_id, session_id uuid, heartbeat_at, handover_to, handover_requested_at)`; view `public.match_scoring_status(match_id, scorer_display_name, since)` (no ids/session).
- Produces RPCs (all: scorer capability, `assert_writable()`):
  - `public.acquire_scoring_lock(match_id uuid, session_id uuid) returns jsonb` (`{held: true}` or raises `LOCK_HELD` with holder display name in DETAIL); lock TTL 2 minutes
  - `public.renew_scoring_lock(match_id uuid, session_id uuid)` → raises `NOT_LOCK_HOLDER` if lost
  - `public.release_scoring_lock(match_id uuid, session_id uuid)`
  - `public.request_handover(match_id uuid, to_user_id uuid)` (holder only; target must have scorer capability), `public.accept_handover(match_id uuid, session_id uuid)` (target only, within 5 minutes)
  - `public.start_match(match_id uuid, home_xi jsonb, away_xi jsonb, toss_winner team_side, toss_decision toss_decision)` — xi entries `{player_id?, name?, is_captain, is_keeper, batting_order}`; validates size = `matches.xi_size` (allow fewer only if ≥ 2 and flagged `short_side`), exactly one captain and keeper per side, players not archived; feature `professional_scoring` if `scoring_mode='professional'`; writes `match_players`, toss, status `in_progress`; requires lock holder
  - `public.amend_match_setup(match_id uuid, home_xi jsonb, away_xi jsonb)` — only before first ball, else `MATCH_STARTED`
  - `public.start_innings(match_id uuid, innings_no int, striker_id uuid, non_striker_id uuid, bowler_id uuid) returns uuid`
- Cron `scoring-session-reaper` every 5 min deletes sessions with `heartbeat_at < now() - interval '10 minutes'`.

- [ ] **Step 1: Write failing tests:** `anon_cannot_acquire_lock` (42501 on execute), `player_cannot_acquire_lock` → `FORBIDDEN`, `scorer_acquires_lock`, `second_scorer_gets_lock_held`, `expired_lock_can_be_taken` (backdate heartbeat 3 min), `renew_after_takeover_not_lock_holder`, `lock_table_not_readable` (anon/authenticated `select` on `private.scoring_sessions` → 42501), `status_view_hides_ids` (`hasnt_column('public','match_scoring_status','session_id')`), `handover_only_to_scorer`, `accept_handover_expired_after_5_min`; setup: `start_match_requires_lock`, `start_match_wrong_xi_size` → `INVALID_INPUT`, `two_captains_rejected`, `professional_mode_requires_feature`, `amend_after_first_ball` → `MATCH_STARTED`, `start_innings_sets_in_progress`, `start_match_blocked_when_suspended`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(db): server-enforced scoring lock, handover and atomic match setup`.

### Task 9: Recording balls

**Files:**
- Modify: `supabase/migrations/20261201000500_scoring.sql` (append)
- Test: `supabase/tests/database/052_record_ball.test.sql`

**Interfaces:**
- Produces: `public.record_ball(ball jsonb, expected_sequence int, session_id uuid) returns ball_events` — guards: scorer + lock holder + `assert_writable()` + innings `in_progress`; `SELECT … FOR UPDATE` on the innings row; if a row with `ball.id` exists → return it unchanged (idempotent replay); if `max(sequence_number)+1 <> expected_sequence` → `SEQUENCE_CONFLICT` (DETAIL includes current max); computes `over_number`/`ball_in_over` server-side using `private.is_legal_delivery`; validation (raise `INVALID_BALL` with a reason code in DETAIL): over limit reached, all-out (team wickets ≥ batting side size − 1 unless `last_man_stands`), bowler bowled previous over, bowler at `max_overs_per_bowler`, free-hit dismissal restrictions, wide/no-ball dismissal restrictions, dismissed player must be striker or non-striker, Tier-2 columns require `professional_scoring` feature.
- Produces: `private.innings_state(innings_id uuid) returns jsonb` (legal balls, team wickets, last bowler, bowler overs map, free-hit flag) used by validation and Task 10.

- [ ] **Step 1: Write failing tests:**
  - `record_ball_assigns_sequence_and_over`
  - `replay_same_id_returns_existing` (call twice; `count(*)` = 1) — Review Focus 2
  - `stale_expected_sequence_conflict` → `SEQUENCE_CONFLICT`
  - `same_sequence_second_device_conflicts` — Review Focus 3: two calls with different ball ids and the same `expected_sequence` → first succeeds, second raises `SEQUENCE_CONFLICT` (true cross-connection concurrency is serialised by the innings `FOR UPDATE`; assert the lock clause exists with `ok(pg_get_functiondef(...) ~ 'FOR UPDATE')`)
  - `non_holder_rejected` → `NOT_LOCK_HOLDER`
  - `wide_first_ball_of_over_not_legal`: after 6 legal balls, a wide gets `over_number` of next over and `ball_in_over` unchanged count (P2-2 server side)
  - `penalty_does_not_consume_ball`
  - `consecutive_over_same_bowler` → `INVALID_BALL`; `bowler_over_limit` → `INVALID_BALL`
  - `free_hit_caught_rejected`, `wide_bowled_rejected`
  - `dismissed_player_must_be_at_crease`
  - `overs_complete_rejected`, `all_out_rejected`, `last_man_stands_allows_tenth_wicket_partner_absent`
  - `tier2_columns_require_feature` → `FEATURE_DISABLED`
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(db): idempotent, lock-checked, validated record_ball`.

### Task 10: Corrections, undo, innings & match completion

**Files:**
- Modify: `supabase/migrations/20261201000500_scoring.sql` (append)
- Test: `supabase/tests/database/053_completion.test.sql`

**Interfaces:**
- Produces: `public.undo_last_ball(innings_id uuid, session_id uuid) returns uuid` (deleted id; records the id in `private.undone_balls(id, innings_id, undone_at)` so a later replay of that id raises `INVALID_BALL` reason `UNDONE` instead of re-inserting); `public.correct_ball(ball_id uuid, patch jsonb, session_id uuid)` (in-progress: lock holder; completed match: admin only, `source='rpc:correct_ball_post_completion'`; re-runs validation over the innings); `public.end_innings(innings_id uuid, reason text, session_id uuid)` (reason persisted to `end_reason`; sets next innings target incl. `bonus_runs`); `public.declare_innings(...)`; `public.complete_match(match_id uuid, session_id uuid)` (computes `result_type`, `winning_side`, margins, `result_text`; marks selected-but-absent players `did_not_play` once Task 11 exists — call `private.on_match_completed(match_id)` stub defined here, implemented in Task 11; notifies attendees via `private.notify`); `public.abandon_match(match_id uuid, reason text)` (scorer/coach/admin).

- [ ] **Step 1: Write failing tests:** `undo_removes_last_only`, `replay_after_undo_rejected` (Review Focus 2) → `INVALID_BALL`/`UNDONE`, `correct_ball_revalidates` (correcting a ball into an illegal state rejected), `post_completion_correction_admin_only`, `end_innings_persists_reason`, `target_includes_bonus_runs`, `complete_match_win_by_runs` / `win_by_wickets` / `tie` structured results, `completed_match_rejects_record_ball` → `INNINGS_NOT_IN_PROGRESS`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(db): undo, corrections and structured match completion`.

### Task 11: Availability & selection

**Files:**
- Create: `supabase/migrations/20261201000600_availability_selection.sql`
- Test: `supabase/tests/database/060_availability.test.sql`, `061_selection.test.sql`

**Interfaces:**
- Produces: `availability_windows(id, title, starts_on, ends_on, deadline timestamptz, created_by, …)`, `matches.availability_window_id` FK; `player_availability(window_id, player_id, status available|unavailable|tentative, note, submitted_by, submitted_at, PK(window_id, player_id))`; `selections(match_id, player_id, status selected|confirmed|withdrawn|did_not_play, position, role player|reserve|12th_man, override_reason, announced_at, confirmed_at, confirmed_by, withdrawn_at, selected_by, PK(match_id, player_id))`; view `player_reliability` (`security_invoker`; RLS-equivalent filter: own/guardian/coach/admin); view `player_membership_status` (stub over `memberships` added in Task 12 — create the view in Task 12).
- RPCs: `public.submit_availability(window_id uuid, player_id uuid, status text, note text)` (actable players, before deadline, `submitted_by` forced); `public.save_selection(match_id uuid, picks jsonb)` (coach; match upcoming; eligibility by competition category; membership rule §7.13 with `override_reason` required to bypass); `public.announce_selection(match_id uuid)` (coach; sets `announced_at`, notifies selected players/guardians idempotently); `public.confirm_selection(match_id uuid, player_id uuid)`, `public.withdraw_selection(match_id uuid, player_id uuid, reason text)` (actable players; before match start); implement `private.on_match_completed`.
- Window creation notifies all active players with linked users via `private.notify` (trigger on insert).
- Cron `availability-deadline-reminders` hourly: notify non-responders whose window deadline is within 24h, idempotency key `availability_reminder:<window>:<user>`.

- [ ] **Step 1: Write failing tests:** availability — `player_submits_own`, `guardian_submits_for_unclaimed_dependant`, `other_player_cannot_submit` → `FORBIDDEN`, `after_deadline` → `DEADLINE_PASSED`, `cannot_move_response_between_windows` (direct UPDATE of `window_id` → 42501), `submitted_by_is_caller`, `reliability_hidden_from_anon` (0 rows / 42501) and `from_other_player`; selection — `coach_saves_selection`, `player_cannot_save` → `FORBIDDEN`, `player_cannot_reselect_after_withdrawal` → `INVALID_TRANSITION`, `confirm_after_match_start` → `MATCH_STARTED`, `membership_required_when_flag_on` → `MEMBERSHIP_REQUIRED` and `override_with_reason_succeeds`, `announce_is_idempotent` (notifications count unchanged on second call), `completion_marks_did_not_play`, `anon_sees_announced_selections_only`, `reminder_cron_registered`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(db): availability and selection workflows`.

### Task 12: Commerce

**Files:**
- Create: `supabase/migrations/20261201000700_commerce.sql`
- Test: `supabase/tests/database/070_orders.test.sql`, `071_memberships.test.sql`

**Interfaces:**
- Produces: `products(id, name, description, category kit|membership, membership_tier text null, price_cents int CHECK >= 0, sizes text[], image_path, is_active)`; `orders(id, reference unique, user_id null FK ON DELETE SET NULL, player_id null, customer_name, customer_email, shipping_address, status pending_payment|paid|fulfilled|cancelled|refunded, amount_total_cents CHECK >= 0, guest_token_hash text null, payment_ref, paid_at, fulfilled_at, cancelled_at, refunded_at, created_at)`; `order_items(id, order_id FK ON DELETE CASCADE, product_id FK RESTRICT, size, qty CHECK 1..20, unit_price_cents)`; `memberships(id, user_id, player_id, order_id, tier, status pending|active|expired|cancelled, valid_from, valid_until)` with partial unique one active per player; `order_reference_seq`; view `player_membership_status`.
- RPCs: `public.create_order(items jsonb, customer jsonb, player_id uuid default null) returns jsonb` (`{order_id, reference, guest_access_token}`; feature `shop`; rate limit `create_order` 10/hour; anon only for kit; validates sizes; totals from products); `public.get_order_by_token(token text) returns jsonb` (anon; includes items and `club_settings` bank details); `public.mark_order_paid(order_id uuid, payment_ref text)` (shop/admin; `pending_payment → paid`; membership activated/extended in same txn: `valid_from = greatest(now(), current valid_until)`, `valid_until = valid_from + 1 year`; notify); `public.fulfil_order(order_id uuid)` (`paid → fulfilled`); `public.cancel_order(order_id uuid, reason text)` (`pending_payment → cancelled`, pending membership cancelled); `public.refund_order(order_id uuid, reason text)` (admin; `paid|fulfilled → refunded`, membership cancelled).
- Cron `membership-expiry` daily `30 0 * * *`: `active` with `valid_until < now()` → `expired`.
- Direct grants: `products` insert/update shop/admin; delete admin; select active for anon/authenticated, all for shop/admin. Orders/items/memberships: SELECT only (owner, guardian, shop, admin); no write grants.

- [ ] **Step 1: Write failing tests:** `direct_insert_paid_order_denied` (42501) — P1-1 regression; `create_order_computes_total_from_products` (client-sent price ignored); `invalid_size_rejected`; `qty_over_20_rejected`; `anon_membership_order_rejected` → `NOT_AUTHENTICATED`; `guest_token_reads_order` and `wrong_token_not_found`; `token_stored_hashed` (`guest_token_hash` ≠ returned token, length 64); `reference_format` matches `'^CLUB-\d{4}-\d{5}$'`; `scorer_cannot_read_orders` (0 rows) — P1-2 regression; `shop_marks_paid_activates_membership`; `mark_paid_twice` → `INVALID_TRANSITION`; `cancelled_to_paid` → `INVALID_TRANSITION`; `renewal_extends_from_current_expiry`; `refund_cancels_membership`; `rate_limit_create_order` → `RATE_LIMITED` on 11th; `shop_feature_disabled` → `FEATURE_DISABLED`; `expiry_cron_registered`; `guardian_reads_dependant_order`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(db): commerce state machine with in-transaction membership activation`.

### Task 13: Content, notifications, enquiries, storage

**Files:**
- Create: `supabase/migrations/20261201000800_content_comms.sql`
- Test: `supabase/tests/database/080_content_comms.test.sql`

**Interfaces:**
- Produces: `articles(id, slug unique, title, excerpt, content_html CHECK length <= 200000, category match_report|club_news|junior_section|announcement|general, cover_image_path, published_at, author_id FK ON DELETE SET NULL, …)` (admin write; public read `published_at <= now()`); `notifications(id, user_id FK ON DELETE CASCADE, type, title, body, data jsonb, idempotency_key unique, read_at, created_at)`; real `private.notify(...)` replacing the Task 6 stub (insert … on conflict (idempotency_key) do nothing; also notifies guardians when called via `private.notify_player(player_id, …)`); `public.mark_notifications_read(ids uuid[])` (allowed while suspended); `enquiries(id, name, email, phone, subject, message CHECK length <= 5000, status new|handled|spam, created_at, handled_by)`; `public.submit_enquiry(name, email, phone, subject, message)` (anon; rate limit 5/hour; basic email regex); storage buckets `club-assets` (2 MB, png/jpeg/webp/svg+xml, admin write), `news-images` (5 MB, png/jpeg/webp, admin write), `product-images` (5 MB, png/jpeg/webp, shop/admin write) with SELECT public and INSERT/UPDATE/DELETE policies.
- Realtime: `alter publication supabase_realtime add table ball_events, innings, matches, notifications`.

- [ ] **Step 1: Write failing tests:** `anon_reads_published_only`, `coach_cannot_write_articles`, `user_reads_only_own_notifications`, `user_cannot_update_notification_body` (42501), `mark_read_works_when_suspended`, `notify_is_idempotent`, `enquiry_rate_limited`, `anon_cannot_read_enquiries`, `bucket_limits` (`select file_size_limit, allowed_mime_types from storage.buckets` equals spec values), `shop_uploads_product_image_not_news_image`, `realtime_publication_tables` (exactly the 4 tables).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(db): content, notifications, enquiries, storage buckets`.

### Task 14: Audit log

**Files:**
- Create: `supabase/migrations/20261201000900_audit.sql`
- Test: `supabase/tests/database/090_audit.test.sql`; Modify: `001_meta.test.sql`

**Interfaces:**
- Produces: `audit.log` (columns per spec §7.6); `audit.capture() trigger` (row-level, SECURITY DEFINER; actor from `auth.uid()` + `private.my_roles()`; `actor_kind` = `user` | `anon` | `operator` (service_role with `app.actor_kind='operator'`) | `system`; `source` from `current_setting('app.source', true)` else `'unknown'`; `request_id` from `request.headers->>'x-request-id'`; UPDATE stores only changed keys, skips no-op); `audit.capture_truncate()` statement trigger; `audit.prevent_mutation()` BEFORE UPDATE/DELETE unless `app.audit_maintenance='on'`; `private.attach_audit(regclass)` and a DO block attaching to every table in `public` plus `private.scoring_sessions`; event trigger `audit_require_trigger` on `ddl_command_end` that auto-attaches to new `public` tables; `public.audit_events` view (`security_invoker`, admin only via `private.has_capability('admin')` predicate); `private.audit_retention()` + cron `audit-retention` monthly `0 3 1 * *`.
- `audit.pseudonymise_subject(user_id uuid, player_id uuid) returns int` (service_role only; runs under `app.audit_maintenance='on'`; replaces `actor_user_id` with a stable sha256 pseudonym and nulls PII keys — `email, phone, date_of_birth, emergency_contact_*, medical_notes, customer_*, shipping_address, first_name, last_name` — in `old_values/new_values` for rows about that subject; returns rows changed). Used by P4 erasure.
- The `begin_rpc` / cron `app.source` convention from Task 2 is now enforced by meta-tests; fix any earlier function that misses it.

- [ ] **Step 1: Write failing tests:** `insert_logged_with_actor` (as coach, create fixture → one row, `actor_user_id = coach`, `actor_roles @> '{coach}'`); `rpc_source_recorded` (`mark_order_paid` → `source='rpc:mark_order_paid'`); `update_stores_changed_fields_only`; `noop_update_not_logged`; `service_role_without_context_is_system_unknown` (Review Focus 5); `operator_context_recorded`; `admin_cannot_delete_audit` and `service_role_cannot_update_audit` → error; `non_admin_reads_no_audit_events` (0 rows); `new_table_auto_audited` (create table in test txn → trigger exists); `pseudonymise_subject_redacts_pii` (update a `player_private` row, pseudonymise → `old_values->>'email'` is null, `actor_user_id` ≠ original). Meta additions in `001_meta`: `every_public_table_audited`; `every_public_rpc_sets_source` (scan `prosrc` of `private` implementations for `app.source`); `every_cron_job_sets_source` (scan `cron.job.command`); `suspended_blocks_all_write_rpcs` (Review Focus 4: for each `public` function not in `tests.suspension_exempt_rpcs()` = `{mark_notifications_read, withdraw_consent, get_order_by_token, my_capabilities}` and not read-only, call with dummy args as admin under `suspended` and expect `CLUB_SUSPENDED` — maintain the dummy-args map in `000_setup`).
- [ ] **Step 2–4:** FAIL → implement → PASS (full suite).
- [ ] **Step 5:** Commit `feat(db): append-only trigger-based audit log with actor attribution`.

### Task 15: Stats views

**Files:**
- Create: `supabase/migrations/20261201001000_stats_views.sql`
- Test: `supabase/tests/database/100_stats.test.sql`

**Interfaces:**
- Produces (all `security_invoker = true`, names via `public_players.display_name` only): `batting_scorecard`, `bowling_scorecard`, `live_match_state`, `career_batting_stats`, `career_bowling_stats`, `career_fielding_stats`, `season_batting_stats`, `season_bowling_stats`, `season_fielding_stats`, `competition_batting_stats`, `competition_bowling_stats`, `competition_fielding_stats`, `career_batting_totals`, `career_bowling_totals`; analytics (gated by `private.feature_enabled('analytics')` in WHERE): `batter_bowler_matchups`, `phase_batting_stats`, `phase_bowling_stats`, `partnership_stats`, `dismissal_analysis`, `scoring_intent`, `bowling_pair_stats`. Column names match the old views (`lib/stats/types.ts`) so P2 changes are minimal. All rules via Task 7 functions.
- Innings membership for batting stats comes from `match_players.batting_order` + any ball where the player is batter, non-striker, or dismissed — not only balls faced.

- [ ] **Step 1: Write failing tests** with a seeded mini-match (helper `tests.seed_match()` added to `000_setup`): `non_striker_runout_counts_innings_and_dismissal`, `not_out_without_facing_counts_innings`, `retired_hurt_is_not_out`, `penalty_not_ball_faced`, `bye_does_not_break_maiden`, `average_null_when_no_dismissals`, `strike_rate_null_when_no_balls`, `analytics_empty_when_feature_off`, `junior_name_masked_in_scorecard_for_anon` (Review Focus 1), `meta_no_view_selects_players_names` (scan `pg_views.definition` for `players.first_name`/`last_name` in anon-readable views).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(db): security-invoker stats views built on shared rule functions`.

### Task 16: Seed, bootstrap verification, types, docs

**Files:**
- Create: `supabase/seed.sql` (local/dev only: personas `admin@local.test`, `coach@`, `scorer@`, `shop@`, `player@`, `guardian@` with password `Password123!`, one season, competition, two opponents, a ground, 14 players incl. 2 juniors, one completed match with balls via RPCs, one upcoming fixture with an open availability window, two products)
- Create: `lib/database.types.ts` (generated)
- Create: `supabase/tests/database/110_bootstrap.test.sql`
- Modify: `docs/production-readiness.md` (P1 statuses), `CLAUDE.md` (replace "Database tables/functions/views", "Granting roles", migration list, edge-function table with the new model), `DEPLOYMENT.md` + `README.md` (migrations now via `supabase db push`; no SQL-editor instructions)

- [ ] **Step 1: Write failing test** `110_bootstrap.test.sql`: as service_role, `bootstrap_club('{"name":"Test CC","order_ref_prefix":"TCC"}', <user>)` → settings name `Test CC`, user has `admin`, entitlements row exists; calling as authenticated → 42501.
- [ ] **Step 2:** Run → PASS expected if Tasks 3–4 complete; if FAIL, fix `bootstrap_club`.
- [ ] **Step 3:** Write `seed.sql`; `npm run db:reset` → completes with no errors (seed uses RPCs under `tests`-like JWT claims or service role with `app.source='seed'`).
- [ ] **Step 4:** `npm run db:types`; `npm run db:lint` → zero warnings; `npm run db:test` → all PASS.
- [ ] **Step 5:** Update docs and tracker: mark P1-1…P1-26 `Done` (or `Superseded`/deferred with reason — P1-16 outbox → P4 per spec §7.11.7), P0-1 `Done`.
- [ ] **Step 6:** Commit `feat(db): dev seed, generated types, docs for new database model`.
- [ ] **Step 7:** Push branch and open draft PR titled "P1: database foundation (draft — app moves in P2)"; CI `db.yml` green.
