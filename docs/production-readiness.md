# Production Readiness Tracker

Single source of truth for taking the platform from "Bedfordview's app" to a production-grade,
multi-club SaaS. Every finding from the 2026-12-01 audit lives here. Work through it project by
project; update the **Status** column as items land and note the commit/PR in **Resolution**.

**Status values:** `Open` · `In progress` · `Done` · `Superseded` (made obsolete by the rebuild — say by what) · `Won't fix` (say why)

**Severity:** `Critical` (exploitable or data-destroying now) · `High` · `Medium` · `Low`

**Verified:** ✔ = confirmed by reading code / reproducing; blank = reviewer finding, re-check before fixing.

---

## Decisions (locked)

| # | Decision | Date |
|---|----------|------|
| D1 | Fresh deployment, **no data migration**. Schema can be restructured freely. | 2026-12-01 |
| D2 | Product is **club-generic SaaS**, sold to multiple clubs. | 2026-12-01 |
| D3 | **One deployment per club** (own Supabase project + Vercel project). No `club_id` multi-tenancy. | 2026-12-01 |
| D4 | Operator (Keyan) **hosts every club in operator-owned accounts**; clubs pay the operator. Operator is the POPIA *operator*; the club is the *responsible party*. | 2026-12-01 |
| D5 | Migrations rewritten from scratch as ~10 domain-ordered files under the Supabase CLI, with pgTAP role-matrix tests in CI. | 2026-12-01 |
| D6 | Roles are **independent capabilities** (admin, coach, scorer, shop), not a linear hierarchy. Admin implies all. Guardian is a relationship, not a role. | 2026-12-01 |
| D7 | Entitlements/billing state are **operator-only writable**; club admins can read but never change them. No in-app super-admin. | 2026-12-01 |
| D8 | Comprehensive, append-only, trigger-based **audit log** on every table. | 2026-12-01 |
| D9 | Everything reproducible from the repo: webhooks/cron in migrations (pg_net/pg_cron + Vault), `config.toml`, scripted provisioning. | 2026-12-01 |
| D10 | Follow industry best practice by default (OWASP ASVS L2, Supabase security guidance, POPIA). | 2026-12-01 |
| D11 | Non-paying clubs: `past_due` → warning; after grace → `suspended` = read-only (public site + data stay up). Plan features enforced in the DB. | 2026-12-01 |
| D12 | Membership required to be selected is a per-club setting, default off, coach override with audited reason. | 2026-12-01 |

## Projects & order

| Project | Scope | Design doc | Status |
|---------|-------|------------|--------|
| **P0** | Immediate hygiene (secrets, dependencies) | — | Done (P0-1..P0-4) |
| **P1** | Database foundation: schema, RLS, RPCs, audit log, pgTAP tests | `docs/superpowers/specs/2026-12-01-database-foundation-design.md` · plan: `docs/superpowers/plans/2026-12-01-database-foundation.md` | Done; merged to `main` |
| **P2** | App fixes on the new schema: API routes, scoring correctness, checkout, UX | P2a switch-over: `docs/superpowers/specs/2026-12-02-app-schema-switchover-design.md` · plan: `docs/superpowers/plans/2026-12-02-app-schema-switchover.md` | P2a (app switch-over) done and merged to `main`; P2b (scoring engine/outbox) and UX/security hardening open — see **P2a follow-ups** |
| **P3** | SaaS layer: provisioning, fleet rollouts, de-branding, entitlements, onboarding, demo | `p2b-hardening` | Built; provisioning/fleet/backups dry-run tested only; P3-7/9/11 partial (operator accounts, attorney) |
| **P4** | Club ecosystem features: email, POPIA, payments, renewals, ICS, rosters | TBD | In progress on `feat/production-readiness`; P4-1, P4-2, P4-4 done |

---

## P0 — Immediate hygiene

| ID | Sev | ✔ | Finding | Where | Fix | Status | Resolution |
|----|-----|---|---------|-------|-----|--------|------------|
| P0-1 | Critical | ✔ | Real `WEBHOOK_SECRET` committed and pushed to GitHub (commit `25976c2`). | `.env.local.example:17` | Replace with placeholder. Treat value as burned: never reuse. If repo is public, consider it public. New deployments generate fresh secrets (P3 provisioning). Add secret scanning (gitleaks pre-commit + GitHub secret scanning). | Done | Secret scrubbed from `.env.local.example` in `10007f5`. The burned value must never be reused; new deployments generate fresh secrets (P3). Secret scanning not yet added. |
| P0-2 | Critical | ✔ | 37 npm vulnerabilities (1 critical: `next@16.2.6`; high: tiptap/prosemirror, sharp, postcss, undici, ws, nanoid). | `package.json` | `npm audit fix`, bump `next`, re-run tests. Add Dependabot/Renovate + `npm audit --omit=dev` in CI. | Done | `npm audit` 0 vulnerabilities: `npm audit fix` (next 16.5.0, undici, ws, zod, sharp, postcss…), tiptap aligned on 3.35.1, vitest 5 + jest-dom 8 + `@types/node` 22. CI runs `npm audit --omit=dev --audit-level=high`; `.github/dependabot.yml` (weekly npm + actions, grouped). |
| P0-3 | Medium | ✔ | 41 ESLint errors (React 19 hook rules, unescaped entities); typecheck fails in test files (vitest globals). | `components/scorer/ScorerShell.tsx` et al. | Fix or explicitly disable per rule with justification; add `vitest/globals` types; make lint + `tsc --noEmit` CI gates. | Done | `npm run lint` 0 errors and `npx tsc --noEmit` clean (vitest globals typed); both are CI gates in the `lint` job. `eaf14fc`, `2dbd8d1` |
| P0-4 | Low | | Vitest `environmentMatchGlobs` deprecated; cold first run failed 146 tests with `document is not defined`. | `vitest.config.ts` | Migrate to vitest `projects` or per-file `// @vitest-environment jsdom`. | Done | Vitest 5 `projects`: `unit` (`*.test.ts`, node) and `dom` (`*.test.tsx`, jsdom). |

## P1 — Database foundation

Most of these are fixed *structurally* by the rebuild; each must have a pgTAP test proving it.

| ID | Sev | ✔ | Finding | Where (old) | Fix in new schema | Status | Resolution |
|----|-----|---|---------|-------------|-------------------|--------|------------|
| P1-1 | Critical | ✔ | Authenticated users can INSERT orders with `status='paid'`, any amount, any `player_id`. | `027:26` | No direct INSERT on orders; `create_order()` RPC computes totals from `products`, forces `pending_payment`. | Done | `create_order()` RPC computes totals server-side; no direct INSERT; pgTAP 070. `f7e57a2`, `b1bec76` |
| P1-2 | Critical | ✔ | 036 hierarchy makes scorer/coach satisfy `has_role('shop')` → read all orders/PII, edit prices, mark paid. | `036:15` | Independent capabilities (D6); `has_capability()`; shop policies require `shop` or `admin` exactly. | Done | Independent capabilities; shop policies need `shop`/`admin` exactly. `4b84e84` |
| P1-3 | High | ✔ | Every authenticated user can read all players' email/phone/DOB incl. minors. | `027:44`, `001:521` | Split `players` (public) / `player_private` (PII) with self/guardian/coach/admin RLS. | Done | `players` / `player_private` split with self/guardian/coach/admin RLS. `f9bb17c`, `0cfed48` |
| P1-4 | High | | All views run as owner → bypass RLS; `player_reliability` leaks minors' availability to anon. | `017:7` + all views | All views `security_invoker = true`; reliability view restricted to coach/admin. | Done | All views `security_invoker`; reliability coach/admin only; anon names via `public_*` views. `22c8c7b`, `d14956b`, `1f51f14` |
| P1-5 | High | | `acquire_scoring_lock` SECURITY DEFINER, no auth check, caller-supplied user id; executable by anon; lock columns publicly readable; lock never enforced on writes. | `027:156`, `005:35` | Lock in private `scoring_sessions` table; RPC uses `auth.uid()` + scorer capability; `record_ball()` RPC enforces lock. | Done | Server-side `private.scoring_sessions`, lock-checked RPCs. `18cb1e3`, `8b33ff6`, `eea30dd` |
| P1-6 | Medium | | Scorer can update any match/innings/ball incl. completed; can edit any player PII and `user_id`. | `037:14-24`, `027:92` | Writes via RPCs with status guards (no edits to completed matches except admin correction RPC, audited). | Done | Writes only via status-guarded RPCs; `correct_ball`/`undo_last_ball`. `18cb1e3`, `d47555b` |
| P1-7 | Medium | | Player can move availability response from closed window to open one; `submitted_by` spoofable. | `035:111-122` | Immutable `window_id/player_id`; `submitted_by` forced to `auth.uid()` by trigger; deadline checked on OLD and NEW. | Done | Window/player immutable, `submitted_by` forced, deadline checked. `339a069`, `56d576d` |
| P1-8 | Medium | | Player can set own selection to any status (re-select after coach withdrawal; edit after match). | `035:142` | `confirm_selection()` / `withdraw_selection()` RPCs with allowed transitions; locked after match start. | Done | `confirm_selection`/`withdraw_selection` state machine, locked after match start. `339a069`, `56d576d` |
| P1-9 | Medium | | `player_claims` INSERT accepts `status='approved'`; claim squatting on children; no self-cancel. | `019_player_claims:31` | `submit_claim()` RPC forces pending; email must match auth email; juniors not claimable by non-guardians; self-cancel. | Done | `submit_claim` forces pending, email match, guardian-only junior claims via `invite_dependant_claim`, self-cancel. `1ed30d7`, `dbf4b49` |
| P1-10 | Medium | | `has_role(uuid, …)` lets anyone probe whether any UUID is admin. | `036:15` | Capability helpers take no user argument — always `auth.uid()`. | Done | Capability helpers take no user argument. `4b84e84` |
| P1-11 | Medium | | `REVOKE … FROM PUBLIC` doesn't remove Supabase's default anon/authenticated EXECUTE grants. | `027:234`, `036:78` | `ALTER DEFAULT PRIVILEGES` revoke EXECUTE on functions from public/anon/authenticated; grant explicitly per function. | Done | `ALTER DEFAULT PRIVILEGES` revoke; explicit grants; meta-test. `132b280` |
| P1-12 | Medium | | `club_config.plan` / `is_demo` writable by club admin. | `028`, `032`, `033` | `club_entitlements` table: no write grants except `service_role` (D7). | Done | `club_entitlements` writable by `service_role` only. `14eecd4`, `689e5db` |
| P1-13 | Medium | ✔ | Client-side `audit_log` inserts silently fail (no INSERT policy); audit trail effectively empty. | `admin/users`, `admin/players`, `admin/matches/new` | Trigger-based audit on every table (D8); remove app-side audit inserts. | Done | Append-only trigger audit on every table with actor attribution and pseudonymised erasure support. `f4dcb82`, `33daeb5` |
| P1-14 | Medium | | Duplicate `019_*` migration numbers break CLI; `001` starts with `DROP TABLE … CASCADE`; many migrations non-idempotent; docs reference 031/033. | `supabase/migrations/` | Replace all with fresh domain migrations (D5); CLI-managed; no destructive statements. | Done | Replaced by ten domain migrations under the CLI (no destructive statements). `10007f5`..`1f51f14` |
| P1-15 | Medium | | `supabase-setup.sql` stale and unsafe; `schema.sql` empty. | repo root | Delete. | Done | `supabase-setup.sql` and empty `schema.sql` deleted. `10007f5` |
| P1-16 | Medium | | Webhooks, secrets, `verify_jwt` live only in dashboard → not reproducible; reminder cron may 401 at the gateway. | — | pg_net triggers + pg_cron jobs in migrations, secrets in Vault, `supabase/config.toml` per function (D9). | Done (outbox deferred) | Cron jobs and in-DB notification triggers are in migrations (`availability-deadline-reminders`, `membership-expiry`, `billing-suspend-after-grace`, `scoring-session-reaper`, `rate-limit-cleanup`, `audit-retention`); edge-function webhooks retired. The pg_net/Vault email outbox is deferred to P4 per spec §7.11.7. `339a069`, `66aba5a` |
| P1-17 | Low | | `notifications` own-row UPDATE allows editing title/body/type. | `015:53` | Column grant on `read_at` only, or `mark_notifications_read()` RPC. | Done | `mark_notifications_read()` RPC; no direct UPDATE. `66aba5a` |
| P1-18 | Low | | FKs without ON DELETE behaviour block user erasure; deleting a player cascades history. | various | Explicit ON DELETE policy per FK; erasure = anonymise, not cascade (P4 POPIA). | Done | Explicit ON DELETE per FK (RESTRICT on orders/memberships players). Erasure flow itself is P4 (POPIA). `34abeae`, `b1bec76` |
| P1-19 | Low | | `ball_events` integrity gaps: no match↔innings consistency, batter≠non-striker, extras type/runs consistency, range checks; validation trigger INSERT-only; concurrent inserts race. | `001`, `037` | Full constraints; validation in `record_ball()` under row lock on innings; UPDATE path via `correct_ball()`. | Done | Full constraints; `record_ball()` under innings row lock, idempotent on id; `correct_ball()`. `34abeae`, `eea30dd`, `d47555b` |
| P1-20 | Low | | `live_match_state` view counts retired_hurt as a wicket. | `001:316` | Rebuilt views share one definition of "wicket" with the engine. | Done | Views share the rule functions (`is_team_wicket`, `is_bowler_wicket`). `34abeae`, `d14956b` |
| P1-21 | Low | | Missing indexes on hot FKs (`ball_events.match_id/batter_id/bowler_id/fielder_id`, `match_players.match_id`, `matches.*`, `selections.player_id`, …). | — | Index every FK; verify with `supabase inspect db` / Splinter lints. | Done | Every FK indexed (meta-test). `132b280`..`66aba5a` |
| P1-22 | Low | | `has_role()`/`current_player_id()` VOLATILE; policies call bare `auth.uid()` (per-row evaluation). | — | Helpers `STABLE`; `(select auth.uid())` in policies per Supabase RLS perf guidance. | Done | Helpers `STABLE`; `(select auth.uid())` in policies. `132b280` |
| P1-23 | Low | | No CHECKs on prices/amounts; inactive products publicly readable; storage bucket without size/MIME limits. | `007`, `034` | `CHECK (>= 0)`, active-only public read, bucket limits + UPDATE policy. | Done | CHECKs on prices; active-only public product read; bucket limits. `b1bec76`, `66aba5a` |
| P1-24 | Low | | No last-admin protection on `user_roles`. | `001:549` | Trigger blocks removing the last admin. | Done | Last-admin trigger with advisory lock. `4b84e84`, `d80d035` |
| P1-25 | Low | | Stats views: batters who never faced a ball get no innings; retired hurt counted as dismissed; penalty counted as ball faced; maiden rule inconsistent with engine. | `008` | Rebuild stats views from a single source of truth that matches the engine (P2-2/P2-3 rules). | Done | Stats views rebuilt on shared rule functions; archived players keep history. `d14956b`, `1f51f14`. Fielding-side penalty totals await the P2 `award_penalty_runs` RPC |
| P1-26 | Low | | Edge functions `on-availability-window-created` and `on-match-completed` have no caller auth. | `supabase/functions/*` | Triggered by pg_net with Vault secret; functions verify secret + re-read state instead of trusting payload. | Superseded | Edge functions deleted (`10007f5`); notifications are in-DB triggers/RPCs with no HTTP caller to authenticate. `339a069`, `66aba5a` |

### P1 follow-ups

Found during P1 and deferred. P2/P3/P4 items to schedule:

**P2 (app / new migrations)**
- **Done** (P2a, `baa01a7`..`eaf14fc`) — Migrate the app to the new schema; replace app auth helpers (`getCurrentPlayerServer`, `isAdmin`, hierarchy assumptions) with `my_capabilities()`.
- **Done** (`eaf14fc`; `vercel.json` is `{}`) — Remove or rework `app/api/cron/availability-deadline-reminder`, `app/api/on-selection-announced`, `/api/admin/set-role` and the `vercel.json` crons that reference retired edge functions / reset-demo.
- **Done** — `award_penalty_runs(match_id, to_side, runs, reason, session_id)` with per-award rows in `penalty_awards` (anon cannot read the reason); in 4-innings formats it never pre-creates the next innings. `1f967f5`, `db1b3f4`, `001b23f`
- **Done** — parameterised `list_audit_events` RPC (filters in SQL) behind `/admin/audit` with actor/date filters. `1f967f5`, `00e6a93`, `9b0113b`
- See **P2 contract** below for the database rules the app must follow.
- Scorer UI must render last-man-stands lone-batter rows specially; adapt to stats behaviour changes (fifties 50–99, NULL strike rate/nickname, live extras as runs, matchup dismissals = bowler wickets).
- Whole-innings revalidation in `correct_ball` is ~1.5s for 50 overs; revisit if UX suffers.
- Svg in `club-assets` bucket: render via `<img>` only.
- **Done** (`1f967f5`: anon granted the opener columns; public pages read them via `INNINGS_COLUMNS`, `66fb2d3`) — Anon cannot read `innings.opening_striker_id`, `opening_non_striker_id`, `opening_bowler_id` (added in migration 500 after migration 400's anon column grant), so public pages can't show openers before the first ball. Fix: `grant select (opening_striker_id, opening_non_striker_id, opening_bowler_id) on public.innings to anon;` in migration 500, plus a meta-test pinning the anon column sets of `innings` and `ball_events`. Any new column on these tables is anon-invisible until granted.
- Consider a separate `matches.abandon_reason` column revoked from anon, so `result_text` never carries scorer free text.

**P3 (from P1 final review)**
- **Done** (`20261203000100_p3_entitlements`) — Allowlist the feature names accepted in `bootstrap_club` `settings.entitlements.features`.
- Run one `supabase db push` + `bootstrap_club` against a throwaway hosted project to confirm the event trigger, pg_cron, Realtime publication, storage and `cf-connecting-ip` header behave as they do locally.
- Per-user rate-limit keys mean bots can create accounts to get fresh budgets (bounded by Supabase Auth signup limits) — consider Turnstile on signup.

**P2 contract** (binding rules for the app, from the P1 final review)
- **Commentary and other scorer free text are never shown to anon.** Anon has no column privilege on `ball_events.commentary`, `fielder_substitute_name`, `fielder2_substitute_name`, `penalty_reason` or `innings.end_reason` (an anon `select *` on those tables returns 42501 — list columns). Public pages render from structured data: `batting_scorecard.dismissal_text` is built from `dismissal_type` + names ("c Smith b Jones", "run out (Smith)", "not out"); ball-by-ball text must be generated client-side from structured fields (`lib/cricket/commentary.ts`), not read from `commentary`. Note `matches.result_text` for an abandoned match still includes the scorer's abandon reason — keep the reason short and impersonal in the scorer UI.
- **Call the anon RPCs from the browser, not from Next.js server code**: `create_order` (guest), `get_order_by_token`, `submit_enquiry`. Rate limits key anon callers on the client IP (`cf-connecting-ip` → `x-real-ip` → `x-client-ip`); calls proxied through a server would share the server's budget. Signed-in callers are keyed on their user id.
- **List `club_settings` columns explicitly** for anon (bank details are column-revoked; `select *` returns 42501).
- **Squad pages read `public_players`** (junior display rule; only active, unarchived players). Never join `players` for anon-facing pages; historical names come from `public_player_names` / `public_match_players`.
- **Dependants need activation**: `add_dependant` creates an inactive junior (max 10 per guardian). It is not on `public_players`, not selectable and not notified until a coach/admin sets `players.is_active = true`; the admin players page needs an "activate" action and a pending-dependants list. Guardians still see and edit their own inactive dependants.
- **Selection notifications**: `selection_announced` keys are `selection_announced:<match>:<player>:<announced_at µs>:<user>` and coach removals send `selection_removed`; the notifications UI should handle both types.
- **`award_penalty_runs` follow-up**: done (`1f967f5`); the scorer's Penalty control uses it.

**P4**
- Erasure flow must capture the auth email before deleting the auth user and pass it as `subject_email` to `audit.pseudonymise_subject`; free-text fields (notes, notification bodies) are not redacted.
- Email/outbox delivery (P1-16 remainder, spec §7.11.7); suspended club currently rejects `submit_enquiry` (revisit with operator).

**Deferred minors (by area)**
- *Club/billing:* `feature_enabled` raises on a malformed boolean instead of failing closed. (Resolved in the final review: `past_due` now requires `grace_ends_at` (CHECK); `bootstrap_club` rejects unknown keys / wrong JSON types with `INVALID_INPUT`, shares one body (`private.bootstrap_apply`) and writes `club_entitlements` from an optional `settings.entitlements` object — the spec deviation where bootstrap did not write entitlements is closed.)
- *Capabilities:* missing negative tests (grant unknown user, non-admin revoke, aal1 admin with MFA flag, club_settings update, reference writes while suspended); last-admin lock test is string-presence only.
- *People/claims:* `players_update` blocks editing/archiving juniors while the juniors feature is off; authenticated can read adult `user_id`; `give_consent` has no dedupe; `review_claim` approve ignores `archived_at` and leaves other pending claims; `CLAIM_EXISTS` precedes `FORBIDDEN` (leaks junior linked state); empty-string phone rejected (send null).
- *Cricket/scoring:* anon sees `matches.created_by`; ball player refs not constrained to the match/side beyond `record_ball`; extra consistency CHECKs (wide/no-ball extras ≥ 1, bye with bat runs); `public_players` omits hidden juniors while `public_match_players` shows 'Junior player'; duplicate player_id case-variant yields 23505; innings 3/4 order and limited-overs edge cases; `unique_violation` on `(innings_id, sequence_number)` mislabelled; substitutes can bat/bowl; setup RPCs check lock holder per user not per device; `release` blocked while suspended; fixture/test gaps (DLS, LMS margin, follow-on, no-ball first of over, free-hit variants).
- *Availability/selection:* guardians of claimed juniors still notified; reliability omits players with no response. (Resolved in the final review: announcement keys are versioned so a re-picked player is re-notified; coach removal of an announced player notifies `selection_removed`; confirm/withdraw lock the match row `FOR SHARE`.)
- *Commerce:* (refund vs `mark_paid` deadlock order resolved in the final review: advisory lock first) `create_order` validation failures not rate limited; NULL in `products.sizes` bypasses size check; `order_items` lacks `membership_tier`; `orders.updated_at` not in column grant; lifecycle RPCs don't require the `shop` feature; guardian reads claimed dependants' orders; test gaps (renewal after expiry, MFA on shop RPCs).
- *Content/comms:* invalid enquiries not rate limited; IP header unbounded in rate-limit key; admin can set article author/cover freely; enquiry `handled_by` history lost; storage test gaps.
- *Audit:* heartbeat-only session updates and `updated_at` not logged; direct REST writes report `source='unknown'`; source meta-tests are substring checks. (Resolved in the final review: `audit_retention_years` has a CHECK — commerce ≥ 7, default ≥ 1 — and the retention job falls back on malformed values.)
- *Stats views:* `fielder2` not credited in fielding stats; opposition bowlers with the same name merge in matchups; partnerships per pair not per wicket; phase boundaries hard-coded for T20; `public_player_names` lists archived players without stats.
- *Tooling:* `npm run db:test` resets without the seed (tests assume an empty club); run `npm run db:reset` afterwards to restore dev data. CI checks the seed applies in a separate step.

### Deferred minors sweep (P4, `20261204000500`..`000700` + app commits on `p4-launch`)

Every item in **Deferred minors** and **P2a follow-ups** below is now fixed, was already resolved, or is accepted with a reason. The lists below are kept for history.

**Accepted (not changed, with reason)**
- Authenticated users can read adult `players.user_id`: session, guardian and claim flows filter on it, and it is an opaque uuid.
- `public_players` omits hidden juniors while scorecards show "Junior player": a scorecard row must exist, and the squad is a roster.
- Setup RPCs check the lock holder per user, not per device: a second device already gets `LOCK_HELD`.
- Guardians of juniors who claimed their own login are still notified: guardians stay informed about a minor's selection and transport.
- Enquiry `handled_by` history: the audit log keeps every old and new value.
- Heartbeat-only and `updated_at`-only changes are not audited: deliberate noise reduction.
- Scoring-lock `pagehide` release has no keepalive: supabase-js `rpc` has no keepalive option, and the 2-minute TTL plus same-session re-acquire cover it.
- Annotation re-enqueue race: harmless, because `record_ball` is idempotent on the ball id and `correct_ball` applies the annotation.
- Scorer roster `user_id` visibility: a P2a decision. The selectable roster for new matches is already limited to active players.
- Server Supabase client `setAll` headers: the installed `@supabase/ssr` API passes none.
- `create_order` / `submit_enquiry` validation failures don't use rate-limit budget: there are no autonomous transactions (see Launch cleanup).
- Match report "all out" assumes 10 wickets: the report has no side size, and "n/9" is still accurate for a short side.
- `/admin/players` "deactivated vs never activated": shown neutrally as **Inactive**. Telling them apart needs an `activated_at` column.
- Tooling notes (`db:test` resets without seed; one `next dev` per checkout): these are how the tools work.

**Fixed (highlights; tests in pgTAP 230/240, integration `club`/`availability`, unit suites)**
- *Club/capabilities:*
  - `feature_enabled` fails closed.
  - Negative capability tests added, plus behavioural last-admin tests.
- *People/claims:*
  - Staff can edit and archive juniors while the juniors feature is off.
  - `give_consent` dedupes.
  - Claims on archived players are refused.
  - The permission check now runs before `CLAIM_EXISTS`.
  - An empty phone or email is stored as null.
- *Cricket/scoring:*
  - Anon can no longer read `matches.created_by`; the app selects an explicit `MATCH_COLUMNS` list.
  - Ball player refs must belong to the ball's match.
  - Extras consistency CHECKs.
  - Duplicate XI ids give `INVALID_INPUT`.
  - The 4th innings can't be batted by the 3rd innings' side.
  - A sequence collision is `SEQUENCE_CONFLICT`.
  - `release_scoring_lock` works while the club is suspended.
  - New tests: LMS margin, follow-on, no-ball as first ball, free-hit variants.
- *Availability:* `player_reliability` includes players with no responses.
- *Commerce:*
  - No NULL sizes.
  - `order_items.membership_tier`.
  - `orders.updated_at` granted.
  - Lifecycle RPCs require the `shop` feature.
  - Guardians read only unclaimed dependants' orders.
  - Renewal-after-expiry and shop MFA tests.
- *Content:* article `author_id` is forced to the caller, and the cover must be in `news-images`.
- *Audit:*
  - Direct REST writes are attributed `rest:<role>`.
  - Behavioural meta-tests for `begin_rpc` names and cron `app.source`.
- *Stats:*
  - Matchups are keyed by opponent.
  - Partnerships are counted per wicket.
  - Phase boundaries scale with the innings overs (`private.over_phase`).
  - Archived players without history are hidden.
  - Over consistency counts complete single-bowler overs only.
  - `list_scorers` labels scorers who have no profile.
- *Scorer/offline:*
  - One-shot revive, so flush and revive no longer cycle.
  - The lock is released if a revive lands after unmount.
  - A lost lock is labelled honestly.
  - Duplicate-tab guard (`components/scorer/tabGuard.ts`).
  - Unsynced balls can be discarded while read-only.
  - Flush hooks are deduped.
  - Queue cap and warning tests.
  - Short-side end-of-innings text.
- *Data layer:*
  - `PGRST116` with multiple rows is `UNKNOWN`.
  - Typed `unwrap`, `unwrapMaybe` and `unwrapCount`.
  - `getSession` makes one auth call.
  - SSR-safe browser client.
  - Per-view typed stats filters.
  - `allPages` paging and count queries replace the silent 100 caps.
  - `23505` never echoes values.
  - Consistent `FORBIDDEN` on 0-row updates.
  - `listMyOrders(playerIds)`.
- *UX:*
  - The admin nav is always mounted and highlights client-side.
  - The hub only forces MFA for admin and shop-only users.
  - The audit table list is centralised (`lib/audit/tables.ts`).
  - Invite errors show their detail.
  - The article editor is locked while read-only.
  - The availability error renders separately.
  - Upload extensions come from the MIME type.
  - Report generator labels fixed.
  - CSV integration test no longer depends on order.

### Launch cleanup (P4, `20261204000400_cleanup`)

Resolved from the follow-ups below and the P1 deferred minors:
- Substitutes cannot bat or bowl (trigger on `ball_events`, `INVALID_BALL` `substitute_batting` / `substitute_bowling`); they may still field.
- Fielding stats credit a run out's second fielder (`fielder2_id`), once per player.
- Rate-limit keys cap the client-supplied IP part at 64 characters.
- **Accepted, not fixed:** `create_order` / `submit_enquiry` validation failures do not consume rate-limit budget, because the raise rolls the counter back and Postgres has no autonomous transactions. These calls write nothing, and the Supabase API gateway limits still apply.
- Contact honeypot renamed `hp_ref` (a `website` field is autofilled by browsers and password managers).
- The notification bell recounts on a Realtime UPDATE (read in another tab or device), on the `/notifications` page's read event and when the tab becomes visible.
- `/live` skips its 30s poll while the tab is hidden (it refetches on return).
- The public `/matches/[id]` header names both sides (`<club> v <opposition>`).
- `/dashboard/family` loads dependants' private details in one query (`listPlayerPrivate`).
- P2-33 accessibility and P2-37 DLS labelling: see the P2 table.
- Photo consent: `/gallery` is static placeholders and holds no member photos, so there is nothing to enforce yet. Photos are published by staff in news articles; if the gallery becomes data-driven, filter on `consents.kind = 'photo'`.

### P2a follow-ups

Found during the P2a app switch-over (plan `docs/superpowers/plans/2026-12-02-app-schema-switchover.md`; ledger `.superpowers/sdd/2026-12-02-app-schema-switchover/progress.md`) and deferred.

**P2b (scoring engine / offline outbox)**
- Engine assumes 10 wickets for all-out; with a short side (fewer than `xi_size` players) the innings should end at players − 1.
- "Select Bowler" prompt renders behind the end-of-innings dialog on the last ball of an over.
- Offline queue is a minimal adapter: redesign as an outbox (P2-7). No discard/retry UI for queued balls after a lock loss unless the queue is flagged for attention; queue idles after a failed reconnect revive until the next ball or `online` event.
- Lock edge cases: flush ↔ revive can cycle when renew fails with a non-`NOT_LOCK_HOLDER` error (add a one-shot flag); a revive landing after unmount leaks the lock for ≤ 2 min; a post-revive `NOT_LOCK_HOLDER` is mislabelled; duplicate browser tabs share the sessionStorage scorer session; `pagehide` release has no keepalive (2-min TTL is the fallback).
- Annotation re-enqueue race (harmless); flush hooks joined twice by the same caller get duplicate outcomes (dedupe); `resequenceQueue` must only follow `onConflict` and renumbers the oldest innings only; queue cap warning/block untested.
- Scorers see archived/inactive players and adult `user_id` in the scorer roster (approved for P2a).

**Data layer (`lib/db`)**
- `PGRST116` multi-row mislabelled `NOT_FOUND`; `unwrap` returns `null` typed as `T`; `getSession` makes two auth calls; browser client singleton lacks a `typeof window` guard; `setAll` ignores the headers argument.
- Stats filters silently ignored on views lacking the column; `any` cast in `fetchView`; `countWins` unwrap trick; lists silently capped at 100 (`listLiveMatches`, pending counts, claim names, product/membership caps).
- `23505` detail may surface raw column values to the user; `updatePlayer` maps 0 rows to `NOT_FOUND` where other updates say `FORBIDDEN`; `ordersCsvRows` `to` boundary semantics; `listMyOrders` by `user_id` only.
- Realtime helpers have no SUBSCRIBED readiness signal (tests wait on UI evidence instead).

**Pages / UX**
- Public `/matches/[id]` header does not name the opposition; `list_scorers` shows every scorer without a player profile as "Scorer" (indistinguishable in the handover list).
- Admin nav can be stale after a soft navigation (`x-pathname` in a shared layout); a shop + coach user at aal1 is sent from the hub to MFA; audit "load more" race and hard-coded table list; deactivated vs never-activated players both shown as pending; invite error detail lost.
- Article editor text is not locked while read-only (save is disabled); `/live` keeps polling while the tab is hidden; notification bell count does not drop when notifications are read elsewhere; N+1 `getPlayerPrivate` on the family page; availability error shown under "No Player Profile".
- Contact honeypot field is named `website` (autofill risk); `bowler_over_consistency` splits a mid-over bowler change; upload extension fallback from the file name; `uploadImage` untested; `reportGenerator` label naming.

**Tests / tooling**
- CRUD tests missing for competition/ground/opponent deletes and the `seasonId` filter; non-owner reliability/membership RLS test; csv row test order-dependent.
- Locally only one `next dev` can run per checkout — use `E2E_PROD=1` with a build when another dev server is up.

## P2 — Application fixes (on the new schema)

| ID | Sev | ✔ | Finding | Where | Fix | Status | Resolution |
|----|-----|---|---------|-------|-----|--------|------------|
| P2-1 | Critical | ✔ | Scoring lock never acquired/renewed/released — two devices can score one innings. | `lib/scoring-lock.ts` (no callers) | Acquire on mount, heartbeat, release on `pagehide`; read-only mode when not holder; uses P1 `record_ball()`. | Done | `components/scorer/useScorerLock.ts`: acquire on mount, ~30s heartbeat, release on `pagehide`, revive a lapsed lock, read-only banner + handover accept; writes via lock-checked `record_ball`; `NOT_LOCK_HOLDER` pauses the queue. `0bf5fde`, `39f8ff1`, `08a403a`, `67321de`; pinned by e2e `scorer/lock-takeover.spec.ts` (`2dbd8d1`) |
| P2-2 | High | ✔ | Wide/no-ball as first delivery of an over triggers end-of-over strike swap (reproduced). | `lib/cricket/engine.ts:139` | `isEndOfOver = isLegalDelivery(ball) && …`; regression test. | Done | End-of-over swap only on a legal delivery (`computeStrikeAfterBall`); regression tests in `engine-laws.test.ts`. |
| P2-3 | High | ✔ | Penalty runs counted as legal ball, ball faced, and cause crossing (reproduced). | `engine.ts:17,148` | Exclude `penalty` from legal deliveries/balls faced/physical runs. | Done | Engine mirrors the server rules: penalties/retirements are non-deliveries (not a ball, not faced, no crossing); parity test against `cricket_rules.json`. |
| P2-4 | High | ✔ | Order confirmation pages query with session-less anon client → RLS returns nothing → 404 after checkout. | `app/(public)/{shop,membership}/order/[id]/page.tsx:22` | Cookie-bound server client; guest access via signed order token. | Done | Member order pages read with the cookie-bound client; guests get a token page `/order?token=` via `get_order_by_token` (bank details from the RPC). `8854121`; e2e `anon/guest-checkout`, `player/membership-paid-by-shop` (`2dbd8d1`) |
| P2-5 | High | ✔ | Contact form fakes success, sends nothing. | `app/contact/page.tsx:26` | Server action → `enquiries` table + email to club; rate limit + honeypot/Turnstile. | Done (email → P4) | `/contact` calls `submit_enquiry` (DB rate limit) with a honeypot; admins triage in `/admin/enquiries`. Email to the club waits for the P4 outbox; no Turnstile. `8854121`, `00e6a93`; e2e `anon/contact-enquiry` (`2dbd8d1`) |
| P2-6 | High | ✔ | No password reset flow. | `app/login` | `/forgot-password` + `/reset-password` via Supabase Auth. | Done | `/forgot-password` → mailed link → `/auth/confirm` (PKCE / token_hash) → `/reset-password`. `f330caf`; e2e `anon/password-reset` via Mailpit (`2dbd8d1`) |
| P2-7 | High | | Offline queue: failed insert drops ball from UI; no flush on mount/timer; undo doesn't remove queued ball (resurrects); offline undo/correct not queued; upsert can overwrite other device's ball; global max-sequence. | `ScorerShell.tsx:683,715`; `lib/offline/queue.ts` | Redesign queue as an outbox of idempotent commands (client-generated UUID per ball) consumed by `record_ball()`; flush on mount/interval/visibility; dead-letter UI. | Done | P2a queue: idempotent client-id balls through `record_ball` with expected sequence, per-match queue, failed saves stay queued, flush on mount/online, attention UI (retry/discard); undo/correct are online-only with an empty queue. Now also retries every 15 s and on `visibilitychange` while balls wait. |
| P2-8 | High | | Ball correction cascade can resurrect a dismissed batter. | `engine.ts:173-207` | Stop cascade at dismissal / carry replacement; tests. | Done | `recomputeBatterSequence` carries the incoming batter into the dismissed batter's slot (last man stands: lone batter + placeholder) and returns a conflict — nothing written — when a later dismissal no longer fits the new positions. Corrections also clear `noball_runs_type` when the type changes. |
| P2-9 | High | | Scorer stuck when no batter available; no all-out < 11; retired-hurt can't return; setup forces ≥ 11. | `ScorerShell.tsx:1519`, `engine.ts:50`, `SetupBccXi.tsx:49` | Configurable XI size + last-man-standing setting; "End innings" always reachable; retired-hurt return. | Done | All out by batting-side size (substitutes excluded) and last man stands (lone batter keeps strike; partner as non-striker placeholder); no batter/bowler prompt once the innings is over; retired-hurt batters can resume; substitutes never offered; End Innings when nobody can come in. Server already enforced XI size 2–15 and all-out. |
| P2-10 | High | | Public match page doesn't follow innings 2; no UPDATE handling; no resume backfill; `/live` drops match during innings break. | `app/(public)/matches/[id]`, `app/live` | Subscribe to match/innings, handle UPDATE/DELETE, refetch on `visibilitychange`; live = match status not innings status. | Done | `/matches/[id]` uses `subscribeMatch` (INSERT/UPDATE/DELETE on matches/innings/balls, unique channel per call) + poll + `visibilitychange` refetch and follows the active innings; `/live` selects by match status (`in_progress`/`innings_break`). `83ee3bb`, `66fb2d3`; e2e `anon/live-second-innings` (`2dbd8d1`) |
| P2-11 | High | | Client-side ball fetches truncated at PostgREST 1000-row cap → wrong season/career stats. | `app/analytics/page.tsx:69`, `app/stats/[id]` | Aggregate in SQL views/RPCs; never pull raw balls for stats. | Done | Career/season/analytics stats come from SQL views (`lib/db/stats.ts`, plus the restored extras views); raw balls are only fetched per match/innings, paged (`getAllMatchBalls`, `getPlayerBattingBalls` for a bounded set of recent matches). `179220c`, `83ee3bb`, `4162828` |
| P2-12 | Medium | | Registration: no rate limit/CAPTCHA, auto-confirmed email, enumeration via 409, weak validation. | `app/api/auth/register/route.ts` | Supabase email confirmation; Turnstile; generic responses; zod validation. | Done (CAPTCHA → P3) | Custom register API removed; `/register` uses Supabase `signUp` with email confirmation (no session until confirmed) and Supabase Auth's sign-up rate limits; the profile is created after confirmation from `/dashboard`. Turnstile remains a P3 item. `f330caf`, `d14b907`, `eaf14fc`; e2e `anon/register-confirm` (`2dbd8d1`) |
| P2-13 | Medium | | Order state machine missing; re-paying extends membership; cancel doesn't revoke; guest orders never create membership; reference race (`count+1`). | `app/api/orders/**` | Moves into P1 RPCs; route becomes thin. Reference from sequence with club prefix. | Done | `app/api/orders/**` (except the CSV export) deleted; checkout and lifecycle call the P1 order RPCs (`create_order`, `mark_order_paid`, `fulfil_order`, `cancel_order`, `refund_order`; reference from the club prefix + sequence). `8854121`, `04f415b`, `eaf14fc`; e2e `player/membership-paid-by-shop` (`2dbd8d1`) |
| P2-14 | Medium | | No CSP header. | `next.config.js` | Nonce-based CSP via middleware; report-only first. | Done | Nonce CSP built per request in `proxy.ts` (`lib/security/csp.ts`): `script-src 'self' 'nonce-…' 'strict-dynamic'`, Supabase https + wss in `connect-src`, `frame-ancestors 'none'`, `object-src 'none'`, `upgrade-insecure-requests`; styles `'unsafe-inline'` (inline style attributes). Enforced by default; `CSP_REPORT_ONLY=1` for a report-only rollout. e2e `anon/csp.spec.ts` asserts the header, a fresh nonce per request and zero violations across public pages incl. the Realtime scorecard. |
| P2-15 | Medium | | Admin layout admits scorer/coach/shop to every admin page; no per-page gating. | `app/admin/layout.tsx:9` | Per-section capability guard + nav filtered by capability. | Done | Per-section capability guard (`lib/auth/sections.ts`, `guardSection` → 404) and capability-filtered admin nav; scorers reach only the match list + scorer, coaches fixtures/selection. `00e6a93`, `9b0113b`, `04f415b`; e2e `admin/sections-gating` (`2dbd8d1`) |
| P2-16 | Medium | | Notifications page leaks Realtime channel (cleanup returned from async fn). Similar `cancelled`-not-checked leaks on public match page. | `app/notifications/page.tsx:66-82` | Register cleanup synchronously; abort on unmount. | Done | Notifications page registers the Realtime cleanup synchronously and checks `cancelled`; public match page drops superseded fetches. `d14b907`, `83ee3bb` |
| P2-17 | Medium | | Homepage "Wins" counts `result_text ILIKE '%won%'` (counts losses). | `app/page.tsx:28` | Structured `result` / `winner_side` column. | Done | Wins counted from the structured `matches.result_type = 'win'` (`countWins`). `83ee3bb` |
| P2-18 | Medium | | Root layout `force-dynamic` disables ISR site-wide. | `app/layout.tsx:7` | Cache club config with tag revalidation; restore ISR. | Done | ISR is not restorable without giving up the server session in the root layout and the nonce CSP (both need per-request rendering), so the cost was removed instead: club branding is cached across requests (`lib/club-branding.ts`, `unstable_cache`, tag `club-branding`, 5 min backstop) and the settings save drops it (`refreshClubBranding` → `updateTag`). `force-dynamic` stays (documented in `app/layout.tsx`). e2e `admin/branding-refresh.spec.ts`. |
| P2-19 | Medium | | Scorer mistake recovery: undo hidden while pickers open; stale pending bowler after undo; correction limited to current over and runs/extras only; retirements count as a ball; no confirm on retire hurt/timed out. | `ScorerShell.tsx`, `CorrectBallModal`, `WicketModal.tsx` | Undo always available; full correction modal (dismissal, players); non-delivery events not balls. | Done | Undo reachable from both pickers and the end-innings block and clears pending picks; retire hurt/out and timed out confirm first; retirements are non-deliveries. "Correct a ball" (match options) opens any ball of the innings: striker, non-striker, bowler, runs/extras, dismissal type and fielder on any ball (cascade re-derives later positions; conflicts surface, nothing written); adding/removing a wicket or changing the end only on the latest ball (it would change who comes in on every later ball). Server re-validates the innings. |
| P2-20 | Medium | | Over-end bowler prompt fires on the innings' final ball. | `ScorerShell.tsx:292,1171` | Check natural end first. | Done | Over-end bowler prompt and "Choose bowler" suppressed when the innings is over. |
| P2-21 | Medium | | No max overs per bowler; consecutive-over rule UI-only. | — | Competition setting + server validation in `record_ball()`. | Done | Server already enforced `max_overs_per_bowler` and consecutive overs in `record_ball`. Competitions now set players per side, last man stands and max overs per bowler (copied to new matches); the scorer's bowler picker greys out bowlers at their limit and never offers substitutes. |
| P2-22 | Medium | | No-ball + byes/leg-byes not representable; crossing wrong. | engine model | Separate `noball_extra_type` or composite extras model. | Done | Server model already had `noball_runs_type`; engine now uses it (bowler charged only the 1, crossing on physical runs) and the no-ball sheet records Off the bat / Byes / Leg-byes; `toBallInput` sends it. |
| P2-23 | Medium | | Fielding-side penalty (`bonus_runs`) ignored by target/natural end/live/result. | `ScorerShell.tsx:840` | Include in target calculation everywhere. | Done | Engine takes `bonusRuns` (innings.bonus_runs) into the total and penalty extras, so score, required runs and natural end match the server; after fielding-side penalty runs in a later innings the scorer re-reads the moved chase target. |
| P2-24 | Medium | | `validate-ball` edge function dead & divergent. | `supabase/functions/validate-ball` | Delete; validation lives in `record_ball()` + shared TS validator. | Done | Edge function deleted in P1; ball validation is `record_ball` + the client `lib/cricket/validators.ts`. `10007f5`, `0bf5fde` |
| P2-25 | Medium | | Hat-trick detection ignores delivery adjacency. | `app/results/[id]/page.tsx:67` | Consecutive legal deliveries by bowler (across overs). | Done | `lib/cricket/milestones.ts` `detectHatTricks`: three wickets in the bowler's consecutive deliveries across overs; a wide/no-ball breaks the streak, non-deliveries are skipped. |
| P2-26 | Medium | | `/live` uses competition overs not match overs; fetches all balls + all match_players every 30s. | `app/live/page.tsx:100` | Use match overs; summary view. | Done | `/live` uses the match's own overs and the `live_match_state` view (no per-poll ball/match_players fetch). `83ee3bb` |
| P2-27 | Low | | Login `next` open-redirect check may be bypassable with tab/newline; middleware drops query string. | `app/login/page.tsx:12` | Parse with `new URL(next, origin)`, require same origin. | Done | `lib/auth/safe-next.ts` (decodes, rejects control chars/backslashes, requires same origin); the proxy keeps the query string in `next`. `f330caf`, `9b0113b` |
| P2-28 | Low | | Auth helper duplicated ~12× with drift; inconsistent 401/403. | `app/api/**` | Single `requireCapability()`; `import 'server-only'` in server clients. | Done | One `getSession` / `requireCapability` (`lib/db/session.ts`), `server-only` server/admin clients, the service client fenced by ESLint; the duplicated API-route auth helpers were deleted with the routes. `baa01a7`, `eaf14fc` |
| P2-29 | Low | | Regex `sanitizeHtml` in results page. | `app/results/[id]/page.tsx:695` | Use `lib/content/sanitize.ts` everywhere. | Done | Results page renders match reports through `sanitizeArticleHtml` (`lib/content/sanitize.ts`). `83ee3bb` |
| P2-30 | Low | | CSV export misses `\t`/`\r` formula prefixes; no BOM; may truncate at 1000 rows. | `lib/csv.ts`, `orders/export` | Extend guard; paginate. | Done | `lib/csv.ts` guards `= + - @ \t \r` prefixes and adds a UTF-8 BOM; `ordersCsvRows` pages through all orders; export dates validated. `3e31dea`, `16de809` |
| P2-31 | Low | | Scorer tap targets < 44px (extras 36, penalty 28, undo 34); 400ms debounce silently drops taps; no persistent unsynced count / retry. | `ExtrasRow.tsx`, `RunButtons` | 44px min; visible debounce feedback; sync status chip. | Done | Extras, penalty and undo are 44px minimum; the accepted run button is highlighted and the rest dim for the 400ms debounce window; the `sync-chip` shows unsynced balls with retry/discard. |
| P2-32 | Low | | End-early reason collected but never saved; end/declare/abandon ignore errors. | `ScorerShell.tsx` | Persist; surface errors. | Done | Reason is passed to `end_innings`; end/declare/abandon go through `runWrite`, which surfaces errors. |
| P2-33 | Low | | Accessibility: low-contrast muted/placeholder text; `outline: none` focus; modals without focus trap; `alert/confirm` dialogs. | `globals.css:211`, admin pages | WCAG 2.2 AA pass; shared accessible Dialog. | Done | Global `:focus-visible` ring and a stronger input focus ring; `--dim` and placeholder text raised to ≥ 4.5:1 on navy. `components/ui/useDialogA11y` (focus in, Tab trap, Escape, focus return) is applied to every scorer modal, the article preview, product and selection-override modals and the scorer's declare/abandon/overs/revise dialogs (`DialogFrame`). `useConfirm` replaces `window.confirm`, and editor image errors render inline. Unit `components/ui/__tests__/dialog.test.tsx`, e2e `admin/confirm-dialog.spec.ts`. |
| P2-34 | Low | | Navigation: Squad, Gallery, Contact, Junior unlinked; gallery is placeholder tiles. | `components/layout` , `app/gallery` | Nav from config; real gallery (P4) or hide. | Done (gallery → P4) | Squad and Contact added to the main nav (desktop breakpoint raised to 1240px so the signed-in nav fits); junior pages redirect to the category-filtered public pages. Gallery is still a placeholder and stays unlinked until the P4 gallery. `885b10d` |
| P2-35 | Low | | Very large page files (900–1100 lines) — admin players/availability/orders/products, shop. | `app/admin/**`, `app/(public)/shop` | Split into components as touched. | Done | Ten pages (shop, admin orders/availability/availability[id]/products/players/select, stats/[id], analytics, dashboard) are split into a thin `page.tsx` plus `_components/` and `_lib/` (with unit tests). The largest page went from 2307 lines to 68. `ScorerShell.tsx` is still large; split it as it's touched. |
| P2-36 | Low | | Maiden rule: engine says byes break a maiden; MCC Laws say they don't. | `engine.ts:436` | Align engine + views with Laws; test. | Done | Engine follows `private.breaks_maiden` (byes/leg-byes/penalties do not spoil a maiden); views already did. |
| P2-37 | Low | | DLS is a simplified formula, always sets `is_dls`. | scorer | Label "approximate" or integrate proper resource table; separate "revise target" from DLS. | Done | The DLS target is labelled "approx." (Standard Edition curve) with a note to use the umpires' official target. The revise dialog takes an optional official or agreed target, which saves `is_dls = false`, so only a computed target is flagged DLS. DLS badges carry a tooltip. |
| P2-38 | Medium | | E2E tests mock Supabase entirely → RLS, API auth, checkout never exercised. | `tests/e2e` | Add integration tier against local Supabase (`supabase start`) for critical flows. | Done | CI also runs `npm run check:bundle` (no service-role code/key in client bundles) after the build. Mocked suite deleted; 16 Playwright journeys run against the real seeded local stack (personas via `/login`, fixtures via `lib/db`, Mailpit for auth email), plus the `lib/db` integration tier; CI runs both on `supabase start` + `db reset`. `2dbd8d1` |

## P3 — SaaS layer

| ID | Sev | Finding / need | Fix | Status | Resolution |
|----|-----|----------------|-----|--------|------------|
| P3-1 | High | Hard-coded Bedfordview / "BCC-" references across ~20 files (login, contact, orders, OG images, report generator, CSV). | Every club-specific string from club settings; lint rule / test that greps for "Bedfordview". | Done | P2a: club name, colours, contact, bank details and order prefix come from `club_settings`; `lib/__tests__/no-hardcoded-club.test.ts` fails on "Bedfordview"/"BCC-" in `app/`, `components/`, `lib/` (`eaf14fc`). Task 16 review: remaining "BCC" labels (dashboard, availability, selection, scorer, result text) now use `club_settings.short_name`, and the guard test matches `\bBCC\b`. Provisioning sets name, short name, order prefix and primary colour from the club manifest (`bootstrap_club`). |
| P3-2 | High | Provisioning is manual / old script assumes dashboard steps. | `scripts/provision-club` (Supabase Management API + Vercel API): project, secrets, Vault, migrations, first admin, domain. Idempotent. | Done (dry-run tested only) | `scripts/provision-club.mjs` + `scripts/lib/provision.mjs` from a `fleet/clubs/<slug>.json` manifest (`fleet/example-club.json`): Supabase project, health wait, keys (memory only), auth config derived from `supabase/config.jsonc`, `supabase db push`, first admin invite, `bootstrap_club` (dollar-quoted), Vercel project (no git link) + env (service role sensitive/production) + domain. Dry run by default (no network); `--apply` needs `PROVISION_CONFIRM=<slug>`; idempotent, re-run resumes. Never run against real accounts yet; unit tests drive it against fake APIs. Old `provision-tenant.sh` removed. |
| P3-3 | High | No fleet rollout of migrations/app updates. | GitHub Action: migrate each club project (from a fleet manifest), staged (canary club first), halt on failure. | Done (dry-run tested only) | `scripts/fleet.mjs` + `.github/workflows/fleet-rollout.yml` (manual, dry run by default, `fleet` environment): canary clubs then general (`needs:`), each club `supabase db push --remote=<url>` then `vercel link/pull/build/deploy --prebuilt --prod`; halts on first failure; secrets masked in output. Vercel projects have no git link, so a push never deploys the fleet. |
| P3-4 | Medium | Entitlements (feature tiers) need operator-only control. | `club_entitlements` (P1) + `hasFeature()` server helper; UI shows upgrade prompt. | Done | `lib/features.ts` + `FeatureUnavailable`: staff see "isn't on your club's plan" (admins get `NEXT_PUBLIC_OPERATOR_CONTACT_EMAIL` as a mailto), members a neutral line; gated `/analytics`, `/shop`, `/admin/products`, add-child, professional mode at match creation (a professional fixture used to be unstartable without the feature); `/admin/settings` Plan section lists each feature with "Ask to add". Feature names allowlisted (`20261203000100_p3_entitlements`, trigger → `INVALID_INPUT`, parity-tested with `FEATURES`). e2e `admin/plan-gating`. |
| P3-5 | Medium | Demo: nightly destructive reset guarded only by a DB flag. | Separate demo deployment; reset requires env `DEPLOYMENT_KIND=demo` **and** entitlement flag; seed via script. | Done | Demo = its own deployment (manifest `"demo": true` → `is_demo` flag + `DEPLOYMENT_KIND=demo`, demo banner with the persona logins). Nightly `.github/workflows/demo-reset.yml` → `scripts/reset-demo.mjs`: refuses without `DEPLOYMENT_KIND=demo`; `private.reset_demo()` (`20261203000200_demo`, owner-only) refuses unless `is_demo`, wipes club data + auth users, then re-applies `supabase/seed.sql` (the dataset CI exercises) + `supabase/demo/after-seed.sql` (Riverside branding). Verified twice against the local stack; pgTAP `180_demo`. Old `seed-demo.ts` (pre-P1 schema) removed. |
| P3-6 | Medium | Onboarding checklist for new club admin. | Keep `/admin/setup` concept, driven by real setup state. | Done | `/admin/setup` from real state (`lib/db/setup.ts`): logo, contact email, staff grants, bank details (shop on), season, players, fixture, availability; steps filtered by who can act (coach dashboard card shows coach steps); admin hub banner until done. e2e `admin/setup-checklist`. |
| P3-7 | Medium | Observability: no error tracking, uptime, or log drain per club. | Sentry (per-club tag), Vercel log drain, uptime checks, Supabase usage alerts. | Mostly done; operator accounts remain | Sentry wired (`@sentry/nextjs`, `instrumentation*.ts`, `lib/observability/sentry.ts`): off unless `NEXT_PUBLIC_SENTRY_DSN`, tag `club` from `NEXT_PUBLIC_CLUB_SLUG` (provisioning sets it and passes a fleet-wide `SENTRY_DSN`), PII scrubbed, CSP allows the ingest origin. Uptime: `GET /api/health` (`app/api/health/route.ts`; 200 after an anonymous `club_settings` read, 503 when the DB is unreachable, `no-store`, no data) polled every 15 min for every `fleet/clubs/*.json` by `.github/workflows/uptime.yml` + `scripts/uptime.mjs` (unit-tested; no secrets; a failing run notifies via GitHub). Source maps: `next.config.js` wraps `withSentryConfig` only when `SENTRY_AUTH_TOKEN` + `SENTRY_ORG` + `SENTRY_PROJECT` are set at build time, uploading maps and deleting them from the output (builds without them are unchanged; documented in DEPLOYMENT.md). Remaining (operator accounts): create the Sentry project and verify the DSN/events/source maps against it, set the three build env vars per club, Vercel log drain, Supabase usage alerts. |
| P3-8 | Medium | Backups/DR: rely on Supabase defaults. | PITR on paid plan; nightly logical dump to operator storage; tested restore runbook. | Built (`p4-launch`); dry-run only against real projects; needs `BACKUP_AGE_RECIPIENT` + the PITR add-on per club | `.github/workflows/backup.yml` + `scripts/backup.mjs`: nightly per-club roles/schema/data/migration-history dump, age-encrypted to the operator key, 35-day artifacts; a failing club does not stop the rest. `scripts/restore-club.mjs` (guarded by `RESTORE_CONFIRM`) + `supabase/restore/*.sql` re-create pg_cron jobs from the history. [docs/RESTORE_RUNBOOK.md](RESTORE_RUNBOOK.md) covers PITR, new-project restore (`provision --until supabase.auth`), email key, storage files, smoke test; local restore drill passed 2026-12-03. |
| P3-9 | Medium | Legal: operator agreement (POPIA s21 operator contract), terms, SLA. | Templates in `docs/legal/`. | Partial | Outlines in `docs/legal/` (operator agreement POPIA s20–21, terms of service, club privacy notice, SLA), marked draft/not legal advice, with the platform's processing facts (data held, children, audit retention, security measures, what is not built yet). Remaining: drafting and review by a South African attorney. |
| P3-10 | Low | Docs drift (README/CLAUDE.md/DEPLOYMENT.md migration ranges, setup steps). | Rewrite after P1. | Done | `DEPLOYMENT.md` rewritten (provisioning, fleet rollout, demo, manual fallback, full env table, plans, troubleshooting); README deploy/status/directories; `docs/DEMO_SCRIPT.md` matches the seeded demo data; CLAUDE.md covers the P3 modules and migrations. |
| P3-11 | Medium | Custom domains + per-club email sender. | Vercel domain via API; email provider domain verification per club. | Partial | Custom domain attached by provisioning (`vercel.domain` step, DNS hint when misconfigured); per-club auth email sender via manifest `smtp` (password from `SMTP_PASS_<SLUG>`). Remaining: sender-domain verification with the email provider, chosen with P4 email delivery. |

## P4 — Club ecosystem features

| ID | Pri | Need | Notes | Status | Resolution |
|----|-----|------|-------|--------|------------|
| P4-1 | High | Transactional email (order + EFT details, availability, selection, reminders, auth). | Resend/Postmark; per-club sender; notification preferences. | Done (`p4-launch`) | Outbox in the database (`private.outbox`, migration `20261204000100_email_outbox`), drained every minute by pg_cron + pg_net: Resend `/emails/batch` (≤100 per tick; a failed batch's rows retry solo), backoff 1→128 min, dead-letter after 8; admin status/failures/retry on **Admin → Settings → Email delivery**. Producers: every in-app notification (per-user opt-out on `/notifications`), order confirmation with EFT details (guest link scrubbed from the outbox once sent), guest order status changes. Per-club sender via manifest `email.from` + `RESEND_API_KEY_<SLUG>` (key in Vault); the same key relays auth emails via Resend SMTP. Local stack sends to Mailpit. Also fixed: `/notifications` links/icons used type names the database never produces (`lib/notifications.ts`). |
| P4-2 | High | POPIA baseline: privacy notice, consent records (adult + guardian), junior display rules, data export/delete, emergency/medical info, photo consent, retention policy. | Schema groundwork in P1 (`player_private`, `consents`). | Done (`p4-launch`); notice text needs attorney review per club | `/privacy` (club-templated notice, `PRIVACY_NOTICE_VERSION` in `lib/privacy.ts`); acceptance required at sign-up (auth metadata) and recorded as a `privacy_notice` consent on profile creation; adding a child requires guardian consent (recorded). `/dashboard/privacy`: consents per player (notice, guardian, photos, club news), own details incl. emergency/medical (correction), JSON export (`export_my_data`), account deletion (password re-check → `prepare_my_erasure` clears/archives the profile and withdraws consents → service-role delete → `erase_audit_subject` pseudonymises the audit log; scorecard names and 7-year order records kept). Migration `20261204000300_popia`. Also fixed: the consents immutability trigger blocked deleting any account that had given a consent (admin deletes too). Photo consent is recorded but not yet enforced in the gallery. |
| P4-3 | High | Payments: PayFast/Yoco/Ozow gateway or proof-of-payment upload; emailed receipts; reconciliation. | Webhook → `mark_order_paid()`. | Partial — gateway needs merchant account | Everything that needs no gateway is built (migration `20261205000100_payments`). **Proof of payment:** buyers (signed-in on `/shop/order/[id]`, `/membership/order/[id]`; guests by order token on `/order?token=`) upload a PDF/JPEG/PNG up to 5 MB to the private `payment-proofs` bucket; `request_payment_proof_upload` authorises (owner, guardian or token; order must await payment; 10/hour) and issues a one-use 15-minute ticket, the bucket's insert policy only accepts a ticketed path, `attach_payment_proof` verifies the stored object and records `proof_path` / `proof_uploaded_at`; replaceable until paid (the old file is retired and removed). Read: buyer (RLS on orders) and shop/admin via 5-minute signed URLs; guests can replace but not re-open their file. Staff get an `order_proof` notification (+ email) linking to `/admin/orders`, which shows a **Proof uploaded** badge, filter and **Open proof**. **Reconciliation:** `mark_order_paid(order_id, payment_ref, payment_method, amount_cents, paid_on, override_note)` (old 2-argument call still works: EFT, full total, today) records method (eft/cash/card/other), amount received, payment date and bank reference; an amount that differs from the total needs a note (`AMOUNT_MISMATCH`); the date cannot be in the future or before the order. `/admin/orders` has a payments-by-date view (totals per method, variance, unpaid for N days) and the CSV gains method, date, amount received, note and proof columns (`?basis=paid` exports by payment date). **Receipt:** marking paid emails the buyer (member or guest, to the order's address) a receipt with amount, date, method, bank reference, lines and membership validity; it replaces the old bare "payment received" email. **Left:** a gateway (PayFast/Yoco/Ozow) once the club has a merchant account: its webhook should call the same `mark_order_paid` with method `card` and the gateway's reference; guest proof viewing; deleting proof files when an account is erased (POPIA) and when the demo is reset. |
| P4-4 | High | Membership lifecycle: expiry cron, renewal reminders (30/7 day), renew flow, outstanding-fees report + CSV. | | Done (`p4-launch`) | Migration `20261204000200_membership_lifecycle`: daily `membership-renewal-reminders` (30- and 7-day stages, skipped once a renewal is ordered), `membership-expiry` now notifies `membership_expired`; both are emailed via P4-1. Renew = buy again from `/shop?for=<player>` (dashboard **Renew**, inside 60 days; payment extends from the current expiry). **Admin → Memberships** (shop/admin, `list_outstanding_fees`): unpaid / none / ended / ending-within-30-days, filters, unpaid total, CSV (formula guard + BOM). |
| P4-5 | Medium | Per-match availability (not per weekend). | | Done | Migration `20261205000200_availability_per_match`. A window still groups a weekend and its linked fixtures, but `player_availability.match_id` (null = whole window, set = that match, which wins) lets a player answer each fixture separately; existing rows stay whole-window answers. `submit_match_availability(window, player, match, status, note)` (guardians for dependants, `DEADLINE_PASSED` on the window's deadline, suspended read-only); `submit_availability` is unchanged and replaces the player's per-match answers. View `match_availability` = effective answer per match; the selection screen reads it. `/availability/[id]` shows a card per match (plus All matches) when the window has 2+ fixtures; `/admin/availability/[id]` has a tab per match; dashboard card shows mixed/partial. Reminders only go to players still missing an answer for an upcoming match; `player_reliability` counts each match's effective answer. **Left:** deadline stays per window; no notification when a match is linked to a window later (reminders cover it). |
| P4-6 | Medium | ICS calendar feeds per team + "add to calendar". | | Done (personal feed skipped) | `GET /api/calendar.ics` (public, anon data only, `lib/calendar/`): RFC 5545 with CRLF, escaping, 75-octet UTF-8-safe folding, UTC times (no VTIMEZONE needed; `X-WR-TIMEZONE` = club zone), stable `UID` `match-<id>@<site host>`, `DTSTAMP`/`LAST-MODIFIED` from `matches.updated_at`, `SEQUENCE` grows with it (reschedules update in place), LOCATION = ground (+ location), competition/format/result/link in the description, `STATUS:CANCELLED` for cancelled matches (abandoned stays, marked in the title). Window: last 60 days onwards. Filters `?category=senior|junior`, `?competition=<id>` ("team" = category/competition: there is no team entity); `?match=<id>` = one-event download. `s-maxage=600`. **Add to calendar** (.ics download + Google Calendar link) in a per-fixture menu on `/fixtures`, `/matches/[id]` (upcoming) and `/selection/[matchId]`; **Subscribe** (webcal:// + copy URL) on `/fixtures` follows the category filter. Duration is an estimate from the overs (no end time is stored). **Not done:** a personal feed of a member's own selections (needs per-user secret tokens: hashed storage, revocation, RLS and a migration), left until asked. |
| P4-7 | Medium | WhatsApp share for selections/fixtures. | Deep links first; API later. | Done (deep links) | Pure text builders in `lib/share/text.ts` (club-timezone dates; fixture, announced XI, result/score). `components/share/ShareLinks`: `https://wa.me/?text=` link always, Web Share sheet when the browser has it, Copy as fallback. Used for a fixture (per-fixture menu on `/fixtures`, `/matches/[id]`, `/selection/[matchId]`), the announced team (`AnnouncedXi`: public view on `/matches/[id]` for upcoming matches, share-only for the coach after **Announce** on `/admin/matches/[id]/select` and on the player's selection page), and score/result (`/matches/[id]` once played, `/results/[id]`, replacing the old copy-link button). Names come only from `public_selections` + `public_players` (`getAnnouncedXi`), so junior display rules apply; hidden players are counted ("+ 1 more"), never named. Open Graph/Twitter tags for `/matches/[id]` and `/results/[id]` (`lib/share/metadata.ts`; `/matches/[id]/opengraph-image` reuses the results image; `metadataBase` from `NEXT_PUBLIC_SITE_URL`). **Left:** WhatsApp Business API (automated sends to groups), per-recipient sharing of unannounced picks. |
| P4-8 | Medium | Real gallery (storage + photo consent). | | Open | |
| P4-9 | Low | Training attendance. | | Open | |
| P4-10 | Low | Volunteer rosters (tea, umpire, scorer, bar). | | Open | |
| P4-11 | Low | Nets/ground booking. | | Open | |
| P4-12 | Low | Sponsor management. | | Open | |
| P4-13 | Low | Committee/AGM documents. | | Open | |
| P4-14 | Low | League result submission export. | | Open | |
| P4-15 | Low | Age-group derivation from DOB; safeguarding checks for junior coaches. | | Open | |

---

## Done well (keep)

- Pure, event-sourced scoring engine with 651 unit tests.
- Server-side price verification; guardian IDOR checks on dependents/orders.
- DOMPurify sanitiser with data-URI and tabnabbing protection.
- Middleware session refresh via `getUser()`; security headers (HSTS, XFO, nosniff, COOP).
- Availability deadline enforced in the database, guardian-aware read/act split.
- Partial unique indexes (one active season, one captain/keeper per side, one active membership).
- Professional-mode annotation merge race handled.
