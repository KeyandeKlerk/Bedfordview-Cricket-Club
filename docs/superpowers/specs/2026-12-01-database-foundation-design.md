# Database Foundation (P1) — Design

**Date:** 2026-12-01
**Status:** Built; merged to `main` (P1 in `docs/production-readiness.md`)
**Tracker:** `docs/production-readiness.md` (P1-* items)
**Supersedes:** all files in `supabase/migrations/` (001–037), `supabase-setup.sql`, `schema.sql`, `docs/superpowers/specs/2026-05-28-saas-readiness-design.md` (for anything database-related)

---

## 1. Intent

The platform is becoming a club-generic cricket SaaS. Each paying club gets its own Supabase project and
Vercel project, all hosted in the operator's accounts. Every club starts from an empty database — no data is
migrated.

The current schema grew by 37 patch migrations and the audit found that its security model leaks: users can
create paid orders, scorers act as shop staff, personal data of minors is readable by any account, views
bypass RLS, an anonymous caller can seize the scoring lock, and the audit log is empty. Because there is no
data to carry forward, the right move is to write the schema once, correctly, with the security model
designed in rather than patched on.

**Success looks like:** a new club can be provisioned from the repo alone; every role can do exactly what its
job needs and nothing more; every change to club data is attributable; and automated tests prove both.

## 2. Goals

1. A fresh, minimal, domain-organised set of migrations that builds the whole database from zero via the
   Supabase CLI, with no destructive or order-fragile statements.
2. Least-privilege access: each capability (admin, coach, scorer, shop), each player, each guardian, and
   anonymous visitors can read and change only what they are expected to.
3. Workflow integrity: state machines (orders, memberships, selections, claims, matches, scoring) are enforced
   in the database, not the UI.
4. Comprehensive, tamper-proof audit logging of every data change, including operator and system actions.
5. Personal information (especially minors') is separated and protected to a POPIA-defensible standard.
6. Full reproducibility: webhooks, scheduled jobs, storage buckets, Realtime publication, function auth
   settings, and secrets wiring all live in the repo.
7. A pgTAP test suite that encodes the access matrix and runs in CI.

## 3. Non-goals

- Changing the app code to use the new schema (that is **P2**). P1 ships database + tests + generated types.
  The `main` branch app will not run against the new schema until P2 lands; P1 and P2 are developed on a
  feature branch and released together.
- Provisioning automation, fleet rollout, de-branding of UI strings (**P3**) — P1 only provides the
  database pieces they need (`club_settings`, `club_entitlements`, bootstrap function).
- New club features (email, payments gateway, renewals, rosters — **P4**). P1 lays schema groundwork only
  where retrofitting would be painful (consents, private player data, structured order items).
- Multi-tenancy (`club_id`). Explicitly ruled out (D3).

## 4. Anti-goals (would be failure even if it "works")

- Any `SECURITY DEFINER` function in an API-exposed schema, or any function executable by `anon` that
  isn't deliberately public.
- Any table in an exposed schema without RLS, or any write policy of `USING (true)`/`WITH CHECK (true)`.
- Trusting caller-supplied identity (`p_user_id` parameters) anywhere.
- The app's server routes using the service-role key for ordinary user actions (it hides the actor from the
  audit log and bypasses RLS).
- Configuration that only exists in a dashboard.
- Security rules without a test that would fail if they regressed.

## 5. Constraints

- Supabase (Postgres 15+/17), Supabase CLI migrations, Supabase Auth (email/password), Realtime, Storage,
  Edge Functions (Deno), `pg_cron`, `pg_net`, Supabase Vault. Hosted on operator-owned Supabase Pro org.
- Next.js app on Vercel uses `@supabase/ssr`; browser and server both act as the signed-in user.
- One club per database; club identity comes from data (`club_settings`), never code.
- South African context: POPIA (incl. s35 special rules for children's personal information), ZAR currency,
  Africa/Johannesburg timezone default (configurable).

## 6. Approaches considered

| Approach | Trade-off | Outcome |
|----------|-----------|---------|
| **A. ~10 domain-ordered migration files** + pgTAP role-matrix tests | Readable, reviewable per domain; normal numbered migrations for future change; more files to maintain | **Chosen** |
| B. Single baseline file | Easiest to run; 3,000+ lines nobody reviews properly | Rejected |
| C. Supabase declarative schemas (`supabase/schemas` + `db diff`) | Neat for tables; diff tooling is newer and historically misses policies, grants, triggers — exactly what this work is about | Rejected |

Deployment model chosen earlier: one Supabase + Vercel project per club, operator-hosted (D3, D4).

## 7. Design

### 7.1 Schemas

| Schema | Exposed via PostgREST? | Contents |
|--------|------------------------|----------|
| `public` | Yes | Tables and `security_invoker` views the app reads/writes, plus the **thin RPC wrappers** the app calls |
| `private` | No | `SECURITY DEFINER` helpers and workflow implementations, scoring sessions, outbox, internal state |
| `audit` | No | Audit log table + trigger function; read only through a `public` RPC/view for admins |

Rules:
- `SECURITY DEFINER` functions live only in `private`, always `SET search_path = ''` and use fully qualified
  names.
- `public` RPCs the app calls are `SECURITY INVOKER` wrappers (or `SECURITY DEFINER` only when they must
  cross into `private`; in that case they re-check `auth.uid()` and capability as their first statement).
- `ALTER DEFAULT PRIVILEGES` in the first migration revokes `EXECUTE` on functions and all privileges on
  tables from `PUBLIC`, `anon`, `authenticated`; every grant is explicit. (P1-11)

### 7.2 Identity & capabilities

- **Capabilities** stored in `public.user_roles(user_id, role, granted_by, granted_at)`, `role IN
  ('admin','coach','scorer','shop')`. A user may hold several. `admin` implies all others. No ladder. (D6,
  P1-2)
- Helper: `private.has_capability(role text) returns boolean` — `STABLE`, `SECURITY DEFINER`, uses
  `(select auth.uid())`, takes **no user argument** (P1-10). Policies call it as
  `(select private.has_capability('coach'))`.
- "Player" is not a role: it is having a linked `players.user_id`. "Guardian" is a row in
  `player_guardians`. "Member" is an active `memberships` row.
- Last-admin protection: trigger on `user_roles` prevents deleting/demoting the last admin. (P1-24)
- Capability grants/revocations only via `public.grant_role()` / `public.revoke_role()` (admin only).
- **Admin MFA (best practice):** capabilities `admin` and `shop` require an `aal2` session —
  `has_capability()` returns false for those roles unless `auth.jwt()->>'aal' = 'aal2'`. Coach/scorer do
  not require MFA (pitch-side usability). *Builder note: P2 must add the TOTP enrol/challenge UI before this
  is switched on; ship behind a `club_settings.require_admin_mfa` flag defaulting to `true` in production
  provisioning.*
- Capabilities are looked up from the table on each request (not baked into JWT claims) so revocation is
  immediate.

### 7.3 Migration files

Located in `supabase/migrations/`, timestamp-prefixed per CLI convention, in this order:

| # | File (suffix) | Contents |
|---|---------------|----------|
| 1 | `foundation` | extensions (`pgcrypto`, `pg_cron`, `pg_net`, `pgtap` for tests only via test setup), schemas, default-privilege revokes, enum types, `updated_at` trigger fn, `private.has_capability`, `private.current_player_id`, guardian helpers |
| 2 | `club` | `club_settings` (singleton, public branding/config), `club_entitlements` (operator-only), `seasons`, `competitions`, `grounds`, `opponents` |
| 3 | `people` | `players`, `player_private`, `player_guardians`, `player_claims`, `user_roles`, `consents` |
| 4 | `cricket` | `matches`, `match_players`, `innings`, `ball_events` + all integrity constraints |
| 5 | `scoring` | `private.scoring_sessions`, scoring RPCs (`acquire/renew/release/handover`, `start_match`, `start_innings`, `record_ball`, `correct_ball`, `undo_last_ball`, `end_innings`, `complete_match`, `abandon_match`) |
| 6 | `availability_selection` | `availability_windows`, `player_availability`, `selections`, RPCs (`submit_availability`, `save_selection`, `announce_selection`, `confirm_selection`, `withdraw_selection`) |
| 7 | `commerce` | `products`, `orders`, `order_items`, `memberships`, `order_reference_seq`, RPCs (`create_order`, `mark_order_paid`, `fulfil_order`, `cancel_order`, `refund_order`) |
| 8 | `content_comms` | `articles`, `notifications`, `enquiries`, storage buckets + policies, `mark_notifications_read` |
| 9 | `integration` | `private.outbox`, dispatcher, `pg_cron` jobs, Vault secret lookups, Realtime publication |
| 10 | `audit` | `audit.log`, generic trigger, attach to every table, `public.audit_events` admin view/RPC |
| 11 | `stats_views` | all public stats/scorecard views (`security_invoker`) |

The audit migration runs after all tables exist and attaches triggers by iterating the catalogue, plus an
event trigger (or CI test) that fails if a new table is created without an audit trigger.

### 7.4 Data model (changes from today)

Only differences and notable decisions are listed; columns otherwise follow current usage in the app
(see `lib/cricket/types.ts`, `lib/stats/types.ts`, and the latest definition of each table in the old
migrations).

**Club**
- `club_settings` (single row, `id boolean PK default true CHECK (id)`): name, short name, colours, logo/
  favicon URLs (validated `https://`), contact email, timezone, currency, bank details, order reference
  prefix, default scoring mode, junior public display mode (`full` | `first_name_initial` | `hidden`,
  default `first_name_initial`), XI size default, `require_admin_mfa`. Public read; admin update.
- `club_entitlements` (single row): `plan`, `features jsonb` (e.g. `professional_scoring`, `analytics`,
  `shop`, `juniors`), `billing_status` (`trial`|`active`|`past_due`|`suspended`), `trial_ends_at`.
  Read: authenticated. **Write: no grants at all except `service_role`** (operator scripts). (D7, P1-12)
- No `plan`/`is_demo` on settings. Demo-ness is a deployment env var (P3).

**People**
- `players`: public identity only — `first_name`, `last_name`, `display_name` (generated per club
  junior-display rule), `is_junior`, batting/bowling style, playing role, jersey number, `is_active`,
  `archived_at`, `user_id` (nullable, unique). Anon may read only through a `public_players` view that
  applies the junior display rule.
- `player_private` (1:1, PK = `player_id`): email, phone, date of birth, emergency contact name/phone,
  medical notes. Read: the player themself, linked guardians, coach, admin. Write: player (own), guardian
  (unclaimed dependants), admin. (P1-3)
- `player_guardians`: unchanged semantics (read scope vs act scope as in migration 035). Created via
  `add_dependant()` RPC (authenticated user becomes guardian of a new junior player) — replaces the
  service-role `/api/dependents` writes.
- `player_claims`: `submit_claim()` forces `pending`, claimant email must equal `auth.email()`, juniors are
  not claimable by non-guardians, `cancel_claim()` for own pending; `review_claim()` admin only. (P1-9)
- `consents` (groundwork for P4): `subject_player_id`, `given_by_user_id`, `kind` (`privacy_notice`,
  `guardian_consent`, `photo`, `marketing`), `version`, `given_at`, `withdrawn_at`. Insert by subject or
  guardian; never updated except `withdrawn_at`.
- Registration creates the auth user via Supabase Auth sign-up (email confirmation **on**); a trigger on
  `auth.users` insert does nothing privileged — players link via claim or `add_dependant`. The
  `/api/auth/register` service-role route is retired (P2).

**Cricket**
- `matches`: adds structured result — `result_type` (`win`|`loss`|`tie`|`no_result`|`abandoned`|`draw`),
  `winning_side`, `margin_runs`, `margin_wickets`; keeps `result_text` as display only. (P2-17)
  `scoring_mode`, `overs_per_innings`, `xi_size`, `last_man_stands boolean`, `max_overs_per_bowler`.
  No lock columns. Status only changes via scoring RPCs.
- `ball_events`: client-generated `id uuid` (idempotency key for offline replay), `sequence_number`
  assigned by `record_ball()`; constraints: innings belongs to match, batter ≠ non-striker, extras type/
  runs consistency, range checks on runs/over/ball, Tier-2 annotation columns as today. Composite extras
  supported (`no_ball` + `bye`/`leg_bye` runs) via `extras_type` + `noball_runs_type`. (P1-19, P2-22)
- `penalty` events are recorded as non-deliveries (do not consume a ball). Retirements/timed out are
  recorded as non-delivery events. The shared definitions ("legal delivery", "wicket", "ball faced",
  "maiden") are written once as SQL functions in `private` and mirrored by the TS engine; a parity test
  suite runs the same fixtures through both. (P1-20, P1-25)

**Scoring**
- `private.scoring_sessions(match_id PK, holder_user_id, session_id, heartbeat_at, handover_to,
  handover_at)`. Not exposed. Public read of "who is scoring" only via `public.match_scoring_status` view
  (display name + since; no ids/session tokens). (P1-5)
- `record_ball(ball jsonb, expected_sequence int)`: checks scorer capability, holds the session, match/
  innings in progress, row-locks the innings, validates the ball (same rules as `lib/cricket/validators.ts`
  plus over/bowler limits), assigns sequence, inserts. Idempotent on `ball.id` (replay returns the existing
  row). Returns a typed error code on conflict (`SEQUENCE_CONFLICT`, `NOT_LOCK_HOLDER`, `INNINGS_COMPLETE`,
  …) that P2's outbox can act on.
- `correct_ball` / `undo_last_ball`: same guards; corrections after a match is completed require admin and
  are flagged in the audit log.
- Direct INSERT/UPDATE/DELETE on `matches` status columns, `innings`, `ball_events`, `match_players`:
  **no grants** to `authenticated`; all through RPCs. Fixture metadata (date, opponent, ground) is updatable
  by admin/coach directly while `status = 'upcoming'`. (P1-6)

**Availability & selection**
- `player_availability`: `window_id`, `player_id` immutable after insert; `submitted_by` set by trigger to
  `auth.uid()`; deadline checked against the stored window. Per-window granularity retained for now (per-
  match availability is P4-5 and will add a nullable `match_id`). (P1-7)
- `selections`: coach via `save_selection()` (validates player eligibility, match upcoming); player/
  guardian via `confirm_selection()` / `withdraw_selection()` with transitions `selected → confirmed`,
  `selected|confirmed → withdrawn`; nothing after match start except coach/admin; `did_not_play` set only by
  `complete_match()`. (P1-8)

**Commerce**
- `orders`: `status IN ('pending_payment','paid','fulfilled','cancelled','refunded')`, `reference` from
  `order_reference_seq` with club prefix (`<PREFIX>-<YYYY>-<NNNNN>`), `amount_total_cents integer CHECK >= 0`,
  `user_id` (nullable for guests), `guest_access_token` (random, for guest order page access, P2-4).
- `order_items` table replaces `line_items jsonb`: product, size (validated against product), qty
  (1–20), unit price snapshot, `membership_tier` derived from product.
- `products`: `price_cents CHECK >= 0`, `category` (`kit`|`membership`), `membership_tier`, `sizes`,
  `is_active`. Anon/authenticated read active only; shop/admin read all.
- `create_order(items, customer, player_id?)`: computes totals from products, validates sizes, guardians
  may order for dependants, rate-limited per user/IP via a `private.rate_limits` table, status forced
  `pending_payment`. Callable by anon for guest kit orders; membership orders require sign-in. (P1-1)
- `mark_order_paid(order_id, payment_ref)` (shop/admin): `pending_payment → paid` only; in the **same
  transaction** creates/extends the membership (no webhook round-trip; `on-order-paid` edge function is
  retired) and enqueues the notification. `fulfil_order`, `cancel_order` (revokes a pending membership),
  `refund_order` (admin; ends membership). (P2-13)
- `memberships`: `status IN ('pending','active','expired','cancelled')`, `valid_from`, `valid_until`;
  written only by commerce RPCs and the expiry cron. Read: owner, guardian, shop, admin.
- No direct INSERT/UPDATE/DELETE grants on orders, order_items, memberships for `authenticated`.

**Content & comms**
- `articles`: admin write (coach may write `match_report` category — *builder's call if not needed*);
  public read published only; HTML sanitised in the app before save (DB stores sanitised HTML; CHECK on
  length).
- `notifications`: users may only call `mark_notifications_read(ids)`; no direct UPDATE. Inserts only by
  RPCs/outbox. (P1-17)
- `enquiries`: contact-form submissions via `submit_enquiry()` (anon, rate-limited); admin read. (P2-5)
- Storage buckets declared in migrations with `file_size_limit` and `allowed_mime_types`: `club-assets`
  (logo/favicon, admin write), `news-images` (admin write), `product-images` (shop write). (P1-23)

### 7.5 Access matrix

R = read, W = write (insert/update/delete as stated), RPC = only via named functions, — = none.
"Own" = rows linked to the caller's player; "Dep" = caller's guardian-linked dependants.

| Resource | anon | authenticated (player/guardian) | scorer | coach | shop | admin |
|----------|------|-------------------------------|--------|-------|------|-------|
| club_settings | R | R | R | R | R | R, W |
| club_entitlements | — | R | R | R | R | R (operator writes via service role) |
| seasons/competitions/grounds/opponents | R | R | R | R, W | R | R, W |
| players (via `public_players`) | R (display rules) | R | R | R, W | R | R, W |
| player_private | — | R/W own, R/W Dep (unclaimed) | — | R | — | R, W |
| player_guardians | — | R own | — | R | — | R, W |
| player_claims | — | RPC submit/cancel, R own | — | — | — | R, RPC review |
| consents | — | R/insert own & Dep, withdraw | — | R | — | R |
| user_roles | — | R own | R own | R own | R own | R, RPC grant/revoke |
| matches (fixture fields) | R | R | R | R, W while upcoming | R | R, W |
| matches/innings/ball_events (scoring) | R | R | RPC | RPC | R | RPC (+ post-completion correction) |
| availability_windows | R | R | R | R, W | R | R, W |
| player_availability | — | R/W own & Dep before deadline | — | R | — | R, W |
| selections | R (announced only) | R own & Dep, RPC confirm/withdraw | R | RPC save/announce | R | RPC |
| player_reliability view | — | R own | — | R | — | R |
| products | R active | R active | R active | R active | R, W | R, W |
| orders / order_items | RPC create (guest kit), R via token | R own & Dep, RPC create | — | — | R, RPC transitions | R, RPC |
| memberships | — | R own & Dep | — | — | R | R, RPC |
| articles | R published | R published | R published | R published | R published | R, W |
| notifications | — | R own, RPC mark read | (same) | (same) | (same) | (same) |
| enquiries | RPC submit | RPC submit | — | — | — | R, W status |
| audit events | — | — | — | — | — | R |
| storage: news-images / club-assets | R | R | R | R | R | W |
| storage: product-images | R | R | R | R | W | W |

Every cell is a pgTAP assertion (§7.8).

### 7.6 Audit logging

- Table `audit.log`: `id bigint identity`, `occurred_at timestamptz default now()`, `txid bigint`,
  `actor_user_id uuid`, `actor_roles text[]`, `actor_kind` (`user`|`operator`|`system`|`anon`),
  `source text` (e.g. `rpc:mark_order_paid`, `cron:membership_expiry`, `script:provision`), `request_id`,
  `table_name`, `record_id text`, `action` (`INSERT`|`UPDATE`|`DELETE`|`TRUNCATE`), `old_values jsonb`,
  `new_values jsonb`, `changed_fields text[]`.
- Generic `AFTER INSERT OR UPDATE OR DELETE FOR EACH ROW` trigger (`SECURITY DEFINER`, in `audit`) on every
  table in `public` (and `private.scoring_sessions`), plus statement-level TRUNCATE trigger. UPDATE stores
  only changed keys in `old_values`/`new_values`; no-op updates are not logged.
- Actor resolution: `auth.uid()` and roles for user requests; for service-role/cron/script work the caller
  must `SET LOCAL app.actor_kind`, `app.source` (and optional `app.actor_note`); if absent the row is still
  written with `actor_kind = 'system'`, `source = 'unknown'` and a CI test ensures every RPC/cron sets it.
  `request_id` from PostgREST `request.headers` (`x-request-id`, set by the app) when present.
- RPCs additionally emit a semantic event (`source = 'rpc:<name>'`) so "who marked order X paid" is a
  single query.
- **Tamper-proofing:** `audit.log` has no UPDATE/DELETE grants for anyone including `service_role`
  (revoked; only the table owner/`postgres` can, and that is the operator break-glass). A `BEFORE UPDATE OR
  DELETE` trigger raises unless `app.audit_maintenance = 'on'` (used only by the retention job).
- **Volume:** `ball_events` is audited (corrections trail matters). Index `(table_name, record_id)`,
  `(actor_user_id, occurred_at)`, BRIN on `occurred_at`.
- **Retention & POPIA:** retention default 7 years for commerce tables, 2 years otherwise (club setting,
  enforced by a monthly cron). Erasure requests (P4) pseudonymise `actor_user_id` and redact PII fields in
  `old_values/new_values` for that subject via an operator function — the *fact* of changes is kept.
- **Read path:** `public.audit_events` view (`security_invoker`) + admin-only RLS; filters by table,
  record, actor, date. Admin UI page is P2.

### 7.7 Integration: outbox, cron, edge functions

- **Outbox pattern** replaces dashboard DB webhooks: RPCs/triggers insert into `private.outbox(id, topic,
  payload, created_at, attempts, next_attempt_at, sent_at, last_error)` in the same transaction as the
  change. A `pg_cron` job every minute claims due rows (`FOR UPDATE SKIP LOCKED`) and dispatches via
  `pg_net` to the relevant edge function with a secret read from **Vault**; exponential backoff, dead-letter
  after N attempts, visible to admin via an RPC. (P1-16, P1-26)
- In-app notifications are created **directly in the RPC transaction** (no edge function needed). Edge
  functions remain only for things needing external I/O (email in P4, match report generation if kept).
- *(Outbox deferred to P4 — see §7.11 item 7.)*
- Edge functions verify the Vault-sourced secret (constant-time compare) and **re-read state** from the DB
  rather than trusting payloads. `supabase/config.toml` declares `verify_jwt` per function.
- `pg_cron` jobs (in migrations): outbox dispatcher (1 min), availability deadline reminders (hourly),
  membership expiry (daily), scoring session reaper (5 min), audit retention (monthly), rate-limit table
  cleanup (hourly). Vercel cron is no longer used.
- Retired: `validate-ball`, `refresh-stats`, `on-order-paid`, `on-availability-window-created`,
  `on-match-completed`, `on-selection-announced` edge functions — their logic moves into RPCs.

### 7.8 Testing

- **pgTAP** suite in `supabase/tests/`, run by `supabase test db` against a local stack:
  - `00_meta`: every `public` table has RLS enabled and at least one policy; no policy uses `true` for
    write; every function in `public`/`private` has explicit EXECUTE grants matching an allowlist; no
    `SECURITY DEFINER` in `public` except the allowlist; every table has the audit trigger; every FK has an
    index; all views are `security_invoker`.
  - `10_access_matrix`: one file per resource; personas (`anon`, `player`, `guardian`, `other_player`,
    `scorer`, `coach`, `shop`, `admin`, `admin_without_mfa`) created by a test helper that sets
    `request.jwt.claims`; asserts every cell of §7.5 positively and negatively.
  - `20_workflows`: state-machine transitions (orders, memberships, selections, claims, matches,
    scoring lock, deadlines) — allowed and rejected paths.
  - `30_audit`: actor attribution for user, RPC, cron/system; immutability.
  - `40_cricket_rules`: ball validation and the shared definitions (legal delivery, penalty, maiden,
    retirements) — same fixtures as the TS engine tests.
- `supabase db lint` (Splinter) must report zero errors/warnings in CI.
- `supabase gen types typescript` output committed to `lib/database.types.ts`; CI fails on drift.
- GitHub Action: start local Supabase, `db reset`, run pgTAP + lint + type drift on every PR.

### 7.9 Bootstrap & local dev

- `supabase/seed.sql` is **local/dev only**: personas for tests and a small fixture dataset. Never run in
  production (provisioning does not invoke it).
- Production bootstrap is `private.bootstrap_club(settings jsonb, admin_email text)` (service role only),
  called by the P3 provisioning script: writes `club_settings`, `club_entitlements`, and grants `admin` to
  the invited first user.
- `supabase/config.toml` committed: auth (email confirmations on, minimum password length 10, leaked-
  password protection on, secure password change, OTP expiry), function `verify_jwt` settings, storage.

### 7.10 Best-practice baseline (applied throughout)

- `timestamptz` everywhere; money as integer cents; `uuid` PKs via `gen_random_uuid()` (client-generated
  for ball events); `text` + `CHECK` or enums for closed sets; `NOT NULL` by default.
- `created_at`, `updated_at` (trigger) on every mutable table; `created_by` where meaningful (set by
  trigger, not caller).
- Every FK indexed and has an explicit `ON DELETE` (`RESTRICT` for history-bearing references, `SET NULL`
  for auth users so erasure works, `CASCADE` only for true children e.g. order_items). Players are
  archived, not deleted. (P1-18, P1-21)
- RLS policies use `(select auth.uid())` and `(select private.has_capability(..))` for initPlan caching;
  helpers `STABLE`; policies scoped `TO authenticated`/`TO anon` explicitly. (P1-22)
- Realtime publication limited to tables the app subscribes to (`ball_events`, `innings`, `matches`,
  `notifications`); Realtime authorisation relies on RLS.
- Rate limiting for anon-callable RPCs (`create_order`, `submit_enquiry`) via `private.rate_limits` keyed
  on IP from request headers.
- Error contract: RPCs raise with `ERRCODE` `P0001` and a stable machine-readable `MESSAGE` code
  (e.g. `ORDER_INVALID_TRANSITION`) + human `DETAIL`, so the app can map to user-facing copy.

## 7.11 Clarifications (builder check, 2026-12-01)

Builder's calls, settled by the designer — marked so the operator can review:

1. **SECURITY DEFINER placement (resolves §4 vs §7.1):** every `public` RPC is `SECURITY INVOKER`; it calls
   a `SECURITY DEFINER` implementation in `private`. `anon`/`authenticated` get `USAGE` on schema `private`
   and `EXECUTE` only on the specific functions they need (the schema is not in PostgREST's exposed list,
   so this does not make them HTTP-callable). The `public` DEFINER allowlist is **empty**; §7.8 meta-test
   enforces that.
2. **First admin bootstrap:** provisioning (P3) first creates the auth user via the Auth Admin API
   (`inviteUserByEmail`), then calls `private.bootstrap_club(settings, admin_user_id uuid)`, which fails if
   the user does not exist. No pending-email slot; the `auth.users` trigger stays non-privileged.
3. **MFA defaults:** `club_settings.require_admin_mfa` column default is `false`; provisioning sets it to
   `true` for production clubs. `has_capability()` only applies to JWT callers; service-role/operator
   paths (bootstrap, cron, scripts) do not go through it. `seed.sql` personas include aal2 claims for
   admin/shop; tests cover the flag on and off, plus the `admin_without_mfa` persona.
4. **Names in anon-facing reads:** every anon-readable view/RPC that exposes a player name joins through
   `public_players` (junior display rule applied). Self, linked guardians, coach and admin see full names.
   Meta-test: no anon-readable view references `players.first_name/last_name` directly.
5. **Guest order access:** `create_order` returns `{order_id, reference, guest_access_token}`; the token is
   32 random bytes (base64url), stored hashed (sha256). `public.get_order_by_token(token)` (anon) returns
   the order + items + bank details; constant-time hash lookup, no enumeration surface. Signed-in owners
   read via RLS as normal.
6. **Rate-limit key:** the app forwards the client IP in a dedicated header (`x-client-ip`, taken from
   Vercel's `x-real-ip`); the RPC reads it from `request.headers`. If absent, a global bucket applies.
   Vercel WAF rate limiting is recommended additionally in P3.
7. **Outbox deferred:** with notifications written in-transaction and every edge function retired, P1 has
   no outbox consumer. Per YAGNI, the outbox + dispatcher is **deferred to P4** (first consumer: email).
   P1 ships `pg_cron` jobs only. Match-report generation on completion moves to the app (P2).
   §7.7 outbox text applies from P4.
8. **Match setup is atomic:** the scorer UI keeps its setup phases client-side (draft persisted locally),
   then `start_match(match_id, home_xi jsonb, away_xi jsonb, captains/keepers, toss)` writes
   `match_players`, toss, and status in one transaction. `start_innings(innings_no, striker, non_striker,
   bowler)` sets openers. Setup corrections before the first ball: `amend_match_setup()` (scorer/coach).

### 7.12 Entitlement & billing enforcement (operator decision)

- **Billing status is enforced in the database.**
  - `active` / `trial`: normal operation.
  - `past_due`: normal operation; `club_entitlements.grace_ends_at` is exposed so the app shows a warning
    banner to admins.
  - `suspended` (operator sets it, or a daily cron sets it automatically once `grace_ends_at` passes):
    **read-only**. All reads, public pages and existing data remain available. Every write RPC and every
    direct-write policy rejects with `CLUB_SUSPENDED`.
  - Exceptions that still work while suspended: `mark_notifications_read`, auth flows, consent withdrawal
    and data-subject requests (POPIA), and audit/operator paths.
- **Features are enforced in the database.**
  - `private.feature_enabled(name)` is checked by the RPCs that create feature-gated data:
    - `professional_scoring`: Tier-2 annotation columns in `record_ball` / `correct_ball`, and
      `start_match` with `scoring_mode='professional'`.
    - `shop`: `create_order` and product writes.
    - `juniors`: `add_dependant` and `is_junior` players.
    - `analytics`: the advanced stats views return no rows (via `security_invoker` + a policy-style
      `WHERE private.feature_enabled('analytics')`).
  - Existing data created under a feature stays readable if the feature is later removed.
- Implementation: a single `private.assert_writable(feature text default null)` called first in every
  write RPC, plus `(select private.club_writable())` in direct-write RLS policies. pgTAP covers each
  status × each write path.

### 7.13 Membership requirement (operator decision)

- A membership never gates the database by default: players can mark availability and be scored without
  one.
- `club_settings.require_membership_for_selection boolean default false`. When true, `save_selection`
  rejects players without an active membership (or, for juniors, a guardian-held membership for them)
  with `MEMBERSHIP_REQUIRED`. Coach/admin can override per selection with a required reason, which is
  audited.
- `public.player_membership_status` view (coach/admin/self/guardian) lets the selection UI always show
  status.

## 8. Decided by the operator

- Unpaid clubs go read-only after a grace period; features enforced in the DB (§7.12).
- Membership-to-play is a per-club setting, off by default, with an audited coach override (§7.13).
- Clean start, no data migration (D1).
- Club-generic SaaS, one deployment per club, operator-hosted (D2–D4).
- Domain-ordered migrations + pgTAP role tests (D5).
- Independent capabilities; guardian is a relationship (D6).
- Operator-only entitlements; no in-app super admin (D7).
- Trigger-based, append-only audit of everything (D8).
- Everything reproducible from repo (D9); industry best practice by default (D10).

## 9. Left to the builder

- Exact column lists beyond what is stated (derive from current app usage and old migrations).
- Which stats views to keep: keep only those the app reads today (see `from('<view>')` usages); merge
  near-duplicates; all `security_invoker`.
- Exact rate-limit thresholds, retry/backoff constants, retention cron schedule.
- File/test naming within the conventions above.
- Whether `articles` needs coach write for match reports (check P2 needs; default admin-only).

## 10. Risks

- **App breakage until P2:** mitigated by developing P1+P2 on one feature branch; `main` unchanged until
  both land.
- **MFA friction for small clubs:** flag-gated; operator can relax per club.
- **pg_net/pg_cron availability:** both are supported on Supabase hosted; outbox design tolerates delays.
- **TS/SQL rule drift:** parity test fixtures shared between engine tests and pgTAP.
