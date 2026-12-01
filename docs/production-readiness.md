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
| **P0** | Immediate hygiene (secrets, dependencies) | — | Open |
| **P1** | Database foundation: schema, RLS, RPCs, audit log, pgTAP tests | `docs/superpowers/specs/2026-12-01-database-foundation-design.md` · plan: `docs/superpowers/plans/2026-12-01-database-foundation.md` | Planned |
| **P2** | App fixes on the new schema: API routes, scoring correctness, checkout, UX | TBD | Not started |
| **P3** | SaaS layer: provisioning, fleet rollouts, de-branding, entitlements, onboarding, demo | TBD | Not started |
| **P4** | Club ecosystem features: email, POPIA, payments, renewals, ICS, rosters | TBD | Not started |

---

## P0 — Immediate hygiene

| ID | Sev | ✔ | Finding | Where | Fix | Status | Resolution |
|----|-----|---|---------|-------|-----|--------|------------|
| P0-1 | Critical | ✔ | Real `WEBHOOK_SECRET` committed and pushed to GitHub (commit `25976c2`). | `.env.local.example:17` | Replace with placeholder. Treat value as burned: never reuse. If repo is public, consider it public. New deployments generate fresh secrets (P3 provisioning). Add secret scanning (gitleaks pre-commit + GitHub secret scanning). | Open | |
| P0-2 | Critical | ✔ | 37 npm vulnerabilities (1 critical: `next@16.2.6`; high: tiptap/prosemirror, sharp, postcss, undici, ws, nanoid). | `package.json` | `npm audit fix`, bump `next`, re-run tests. Add Dependabot/Renovate + `npm audit --omit=dev` in CI. | Open | |
| P0-3 | Medium | ✔ | 41 ESLint errors (React 19 hook rules, unescaped entities); typecheck fails in test files (vitest globals). | `components/scorer/ScorerShell.tsx` et al. | Fix or explicitly disable per rule with justification; add `vitest/globals` types; make lint + `tsc --noEmit` CI gates. | Open | |
| P0-4 | Low | | Vitest `environmentMatchGlobs` deprecated; cold first run failed 146 tests with `document is not defined`. | `vitest.config.ts` | Migrate to vitest `projects` or per-file `// @vitest-environment jsdom`. | Open | |

## P1 — Database foundation

Most of these are fixed *structurally* by the rebuild; each must have a pgTAP test proving it.

| ID | Sev | ✔ | Finding | Where (old) | Fix in new schema | Status | Resolution |
|----|-----|---|---------|-------------|-------------------|--------|------------|
| P1-1 | Critical | ✔ | Authenticated users can INSERT orders with `status='paid'`, any amount, any `player_id`. | `027:26` | No direct INSERT on orders; `create_order()` RPC computes totals from `products`, forces `pending_payment`. | Open | |
| P1-2 | Critical | ✔ | 036 hierarchy makes scorer/coach satisfy `has_role('shop')` → read all orders/PII, edit prices, mark paid. | `036:15` | Independent capabilities (D6); `has_capability()`; shop policies require `shop` or `admin` exactly. | Open | |
| P1-3 | High | ✔ | Every authenticated user can read all players' email/phone/DOB incl. minors. | `027:44`, `001:521` | Split `players` (public) / `player_private` (PII) with self/guardian/coach/admin RLS. | Open | |
| P1-4 | High | | All views run as owner → bypass RLS; `player_reliability` leaks minors' availability to anon. | `017:7` + all views | All views `security_invoker = true`; reliability view restricted to coach/admin. | Open | |
| P1-5 | High | | `acquire_scoring_lock` SECURITY DEFINER, no auth check, caller-supplied user id; executable by anon; lock columns publicly readable; lock never enforced on writes. | `027:156`, `005:35` | Lock in private `scoring_sessions` table; RPC uses `auth.uid()` + scorer capability; `record_ball()` RPC enforces lock. | Open | |
| P1-6 | Medium | | Scorer can update any match/innings/ball incl. completed; can edit any player PII and `user_id`. | `037:14-24`, `027:92` | Writes via RPCs with status guards (no edits to completed matches except admin correction RPC, audited). | Open | |
| P1-7 | Medium | | Player can move availability response from closed window to open one; `submitted_by` spoofable. | `035:111-122` | Immutable `window_id/player_id`; `submitted_by` forced to `auth.uid()` by trigger; deadline checked on OLD and NEW. | Open | |
| P1-8 | Medium | | Player can set own selection to any status (re-select after coach withdrawal; edit after match). | `035:142` | `confirm_selection()` / `withdraw_selection()` RPCs with allowed transitions; locked after match start. | Open | |
| P1-9 | Medium | | `player_claims` INSERT accepts `status='approved'`; claim squatting on children; no self-cancel. | `019_player_claims:31` | `submit_claim()` RPC forces pending; email must match auth email; juniors not claimable by non-guardians; self-cancel. | Open | |
| P1-10 | Medium | | `has_role(uuid, …)` lets anyone probe whether any UUID is admin. | `036:15` | Capability helpers take no user argument — always `auth.uid()`. | Open | |
| P1-11 | Medium | | `REVOKE … FROM PUBLIC` doesn't remove Supabase's default anon/authenticated EXECUTE grants. | `027:234`, `036:78` | `ALTER DEFAULT PRIVILEGES` revoke EXECUTE on functions from public/anon/authenticated; grant explicitly per function. | Open | |
| P1-12 | Medium | | `club_config.plan` / `is_demo` writable by club admin. | `028`, `032`, `033` | `club_entitlements` table: no write grants except `service_role` (D7). | Open | |
| P1-13 | Medium | ✔ | Client-side `audit_log` inserts silently fail (no INSERT policy); audit trail effectively empty. | `admin/users`, `admin/players`, `admin/matches/new` | Trigger-based audit on every table (D8); remove app-side audit inserts. | Open | |
| P1-14 | Medium | | Duplicate `019_*` migration numbers break CLI; `001` starts with `DROP TABLE … CASCADE`; many migrations non-idempotent; docs reference 031/033. | `supabase/migrations/` | Replace all with fresh domain migrations (D5); CLI-managed; no destructive statements. | Open | |
| P1-15 | Medium | | `supabase-setup.sql` stale and unsafe; `schema.sql` empty. | repo root | Delete. | Open | |
| P1-16 | Medium | | Webhooks, secrets, `verify_jwt` live only in dashboard → not reproducible; reminder cron may 401 at the gateway. | — | pg_net triggers + pg_cron jobs in migrations, secrets in Vault, `supabase/config.toml` per function (D9). | Open | |
| P1-17 | Low | | `notifications` own-row UPDATE allows editing title/body/type. | `015:53` | Column grant on `read_at` only, or `mark_notifications_read()` RPC. | Open | |
| P1-18 | Low | | FKs without ON DELETE behaviour block user erasure; deleting a player cascades history. | various | Explicit ON DELETE policy per FK; erasure = anonymise, not cascade (P4 POPIA). | Open | |
| P1-19 | Low | | `ball_events` integrity gaps: no match↔innings consistency, batter≠non-striker, extras type/runs consistency, range checks; validation trigger INSERT-only; concurrent inserts race. | `001`, `037` | Full constraints; validation in `record_ball()` under row lock on innings; UPDATE path via `correct_ball()`. | Open | |
| P1-20 | Low | | `live_match_state` view counts retired_hurt as a wicket. | `001:316` | Rebuilt views share one definition of "wicket" with the engine. | Open | |
| P1-21 | Low | | Missing indexes on hot FKs (`ball_events.match_id/batter_id/bowler_id/fielder_id`, `match_players.match_id`, `matches.*`, `selections.player_id`, …). | — | Index every FK; verify with `supabase inspect db` / Splinter lints. | Open | |
| P1-22 | Low | | `has_role()`/`current_player_id()` VOLATILE; policies call bare `auth.uid()` (per-row evaluation). | — | Helpers `STABLE`; `(select auth.uid())` in policies per Supabase RLS perf guidance. | Open | |
| P1-23 | Low | | No CHECKs on prices/amounts; inactive products publicly readable; storage bucket without size/MIME limits. | `007`, `034` | `CHECK (>= 0)`, active-only public read, bucket limits + UPDATE policy. | Open | |
| P1-24 | Low | | No last-admin protection on `user_roles`. | `001:549` | Trigger blocks removing the last admin. | Open | |
| P1-25 | Low | | Stats views: batters who never faced a ball get no innings; retired hurt counted as dismissed; penalty counted as ball faced; maiden rule inconsistent with engine. | `008` | Rebuild stats views from a single source of truth that matches the engine (P2-2/P2-3 rules). | Open | |
| P1-26 | Low | | Edge functions `on-availability-window-created` and `on-match-completed` have no caller auth. | `supabase/functions/*` | Triggered by pg_net with Vault secret; functions verify secret + re-read state instead of trusting payload. | Open | |

## P2 — Application fixes (on the new schema)

| ID | Sev | ✔ | Finding | Where | Fix | Status | Resolution |
|----|-----|---|---------|-------|-----|--------|------------|
| P2-1 | Critical | ✔ | Scoring lock never acquired/renewed/released — two devices can score one innings. | `lib/scoring-lock.ts` (no callers) | Acquire on mount, heartbeat, release on `pagehide`; read-only mode when not holder; uses P1 `record_ball()`. | Open | |
| P2-2 | High | ✔ | Wide/no-ball as first delivery of an over triggers end-of-over strike swap (reproduced). | `lib/cricket/engine.ts:139` | `isEndOfOver = isLegalDelivery(ball) && …`; regression test. | Open | |
| P2-3 | High | ✔ | Penalty runs counted as legal ball, ball faced, and cause crossing (reproduced). | `engine.ts:17,148` | Exclude `penalty` from legal deliveries/balls faced/physical runs. | Open | |
| P2-4 | High | ✔ | Order confirmation pages query with session-less anon client → RLS returns nothing → 404 after checkout. | `app/(public)/{shop,membership}/order/[id]/page.tsx:22` | Cookie-bound server client; guest access via signed order token. | Open | |
| P2-5 | High | ✔ | Contact form fakes success, sends nothing. | `app/contact/page.tsx:26` | Server action → `enquiries` table + email to club; rate limit + honeypot/Turnstile. | Open | |
| P2-6 | High | ✔ | No password reset flow. | `app/login` | `/forgot-password` + `/reset-password` via Supabase Auth. | Open | |
| P2-7 | High | | Offline queue: failed insert drops ball from UI; no flush on mount/timer; undo doesn't remove queued ball (resurrects); offline undo/correct not queued; upsert can overwrite other device's ball; global max-sequence. | `ScorerShell.tsx:683,715`; `lib/offline/queue.ts` | Redesign queue as an outbox of idempotent commands (client-generated UUID per ball) consumed by `record_ball()`; flush on mount/interval/visibility; dead-letter UI. | Open | |
| P2-8 | High | | Ball correction cascade can resurrect a dismissed batter. | `engine.ts:173-207` | Stop cascade at dismissal / carry replacement; tests. | Open | |
| P2-9 | High | | Scorer stuck when no batter available; no all-out < 11; retired-hurt can't return; setup forces ≥ 11. | `ScorerShell.tsx:1519`, `engine.ts:50`, `SetupBccXi.tsx:49` | Configurable XI size + last-man-standing setting; "End innings" always reachable; retired-hurt return. | Open | |
| P2-10 | High | | Public match page doesn't follow innings 2; no UPDATE handling; no resume backfill; `/live` drops match during innings break. | `app/(public)/matches/[id]`, `app/live` | Subscribe to match/innings, handle UPDATE/DELETE, refetch on `visibilitychange`; live = match status not innings status. | Open | |
| P2-11 | High | | Client-side ball fetches truncated at PostgREST 1000-row cap → wrong season/career stats. | `app/analytics/page.tsx:69`, `app/stats/[id]` | Aggregate in SQL views/RPCs; never pull raw balls for stats. | Open | |
| P2-12 | Medium | | Registration: no rate limit/CAPTCHA, auto-confirmed email, enumeration via 409, weak validation. | `app/api/auth/register/route.ts` | Supabase email confirmation; Turnstile; generic responses; zod validation. | Open | |
| P2-13 | Medium | | Order state machine missing; re-paying extends membership; cancel doesn't revoke; guest orders never create membership; reference race (`count+1`). | `app/api/orders/**` | Moves into P1 RPCs; route becomes thin. Reference from sequence with club prefix. | Open | |
| P2-14 | Medium | | No CSP header. | `next.config.js` | Nonce-based CSP via middleware; report-only first. | Open | |
| P2-15 | Medium | | Admin layout admits scorer/coach/shop to every admin page; no per-page gating. | `app/admin/layout.tsx:9` | Per-section capability guard + nav filtered by capability. | Open | |
| P2-16 | Medium | | Notifications page leaks Realtime channel (cleanup returned from async fn). Similar `cancelled`-not-checked leaks on public match page. | `app/notifications/page.tsx:66-82` | Register cleanup synchronously; abort on unmount. | Open | |
| P2-17 | Medium | | Homepage "Wins" counts `result_text ILIKE '%won%'` (counts losses). | `app/page.tsx:28` | Structured `result` / `winner_side` column. | Open | |
| P2-18 | Medium | | Root layout `force-dynamic` disables ISR site-wide. | `app/layout.tsx:7` | Cache club config with tag revalidation; restore ISR. | Open | |
| P2-19 | Medium | | Scorer mistake recovery: undo hidden while pickers open; stale pending bowler after undo; correction limited to current over and runs/extras only; retirements count as a ball; no confirm on retire hurt/timed out. | `ScorerShell.tsx`, `CorrectBallModal`, `WicketModal.tsx` | Undo always available; full correction modal (dismissal, players); non-delivery events not balls. | Open | |
| P2-20 | Medium | | Over-end bowler prompt fires on the innings' final ball. | `ScorerShell.tsx:292,1171` | Check natural end first. | Open | |
| P2-21 | Medium | | No max overs per bowler; consecutive-over rule UI-only. | — | Competition setting + server validation in `record_ball()`. | Open | |
| P2-22 | Medium | | No-ball + byes/leg-byes not representable; crossing wrong. | engine model | Separate `noball_extra_type` or composite extras model. | Open | |
| P2-23 | Medium | | Fielding-side penalty (`bonus_runs`) ignored by target/natural end/live/result. | `ScorerShell.tsx:840` | Include in target calculation everywhere. | Open | |
| P2-24 | Medium | | `validate-ball` edge function dead & divergent. | `supabase/functions/validate-ball` | Delete; validation lives in `record_ball()` + shared TS validator. | Open | |
| P2-25 | Medium | | Hat-trick detection ignores delivery adjacency. | `app/results/[id]/page.tsx:67` | Consecutive legal deliveries by bowler (across overs). | Open | |
| P2-26 | Medium | | `/live` uses competition overs not match overs; fetches all balls + all match_players every 30s. | `app/live/page.tsx:100` | Use match overs; summary view. | Open | |
| P2-27 | Low | | Login `next` open-redirect check may be bypassable with tab/newline; middleware drops query string. | `app/login/page.tsx:12` | Parse with `new URL(next, origin)`, require same origin. | Open | |
| P2-28 | Low | | Auth helper duplicated ~12× with drift; inconsistent 401/403. | `app/api/**` | Single `requireCapability()`; `import 'server-only'` in server clients. | Open | |
| P2-29 | Low | | Regex `sanitizeHtml` in results page. | `app/results/[id]/page.tsx:695` | Use `lib/content/sanitize.ts` everywhere. | Open | |
| P2-30 | Low | | CSV export misses `\t`/`\r` formula prefixes; no BOM; may truncate at 1000 rows. | `lib/csv.ts`, `orders/export` | Extend guard; paginate. | Open | |
| P2-31 | Low | | Scorer tap targets < 44px (extras 36, penalty 28, undo 34); 400ms debounce silently drops taps; no persistent unsynced count / retry. | `ExtrasRow.tsx`, `RunButtons` | 44px min; visible debounce feedback; sync status chip. | Open | |
| P2-32 | Low | | End-early reason collected but never saved; end/declare/abandon ignore errors. | `ScorerShell.tsx` | Persist; surface errors. | Open | |
| P2-33 | Low | | Accessibility: low-contrast muted/placeholder text; `outline: none` focus; modals without focus trap; `alert/confirm` dialogs. | `globals.css:211`, admin pages | WCAG 2.2 AA pass; shared accessible Dialog. | Open | |
| P2-34 | Low | | Navigation: Squad, Gallery, Contact, Junior unlinked; gallery is placeholder tiles. | `components/layout` , `app/gallery` | Nav from config; real gallery (P4) or hide. | Open | |
| P2-35 | Low | | Very large page files (900–1100 lines) — admin players/availability/orders/products, shop. | `app/admin/**`, `app/(public)/shop` | Split into components as touched. | Open | |
| P2-36 | Low | | Maiden rule: engine says byes break a maiden; MCC Laws say they don't. | `engine.ts:436` | Align engine + views with Laws; test. | Open | |
| P2-37 | Low | | DLS is a simplified formula, always sets `is_dls`. | scorer | Label "approximate" or integrate proper resource table; separate "revise target" from DLS. | Open | |
| P2-38 | Medium | | E2E tests mock Supabase entirely → RLS, API auth, checkout never exercised. | `tests/e2e` | Add integration tier against local Supabase (`supabase start`) for critical flows. | Open | |

## P3 — SaaS layer

| ID | Sev | Finding / need | Fix | Status | Resolution |
|----|-----|----------------|-----|--------|------------|
| P3-1 | High | Hard-coded Bedfordview / "BCC-" references across ~20 files (login, contact, orders, OG images, report generator, CSV). | Every club-specific string from club settings; lint rule / test that greps for "Bedfordview". | Open | |
| P3-2 | High | Provisioning is manual / old script assumes dashboard steps. | `scripts/provision-club` (Supabase Management API + Vercel API): project, secrets, Vault, migrations, first admin, domain. Idempotent. | Open | |
| P3-3 | High | No fleet rollout of migrations/app updates. | GitHub Action: migrate each club project (from a fleet manifest), staged (canary club first), halt on failure. | Open | |
| P3-4 | Medium | Entitlements (feature tiers) need operator-only control. | `club_entitlements` (P1) + `hasFeature()` server helper; UI shows upgrade prompt. | Open | |
| P3-5 | Medium | Demo: nightly destructive reset guarded only by a DB flag. | Separate demo deployment; reset requires env `DEPLOYMENT_KIND=demo` **and** entitlement flag; seed via script. | Open | |
| P3-6 | Medium | Onboarding checklist for new club admin. | Keep `/admin/setup` concept, driven by real setup state. | Open | |
| P3-7 | Medium | Observability: no error tracking, uptime, or log drain per club. | Sentry (per-club tag), Vercel log drain, uptime checks, Supabase usage alerts. | Open | |
| P3-8 | Medium | Backups/DR: rely on Supabase defaults. | PITR on paid plan; nightly logical dump to operator storage; tested restore runbook. | Open | |
| P3-9 | Medium | Legal: operator agreement (POPIA s21 operator contract), terms, SLA. | Templates in `docs/legal/`. | Open | |
| P3-10 | Low | Docs drift (README/CLAUDE.md/DEPLOYMENT.md migration ranges, setup steps). | Rewrite after P1. | Open | |
| P3-11 | Medium | Custom domains + per-club email sender. | Vercel domain via API; email provider domain verification per club. | Open | |

## P4 — Club ecosystem features

| ID | Pri | Need | Notes | Status | Resolution |
|----|-----|------|-------|--------|------------|
| P4-1 | High | Transactional email (order + EFT details, availability, selection, reminders, auth). | Resend/Postmark; per-club sender; notification preferences. | Open | |
| P4-2 | High | POPIA baseline: privacy notice, consent records (adult + guardian), junior display rules, data export/delete, emergency/medical info, photo consent, retention policy. | Schema groundwork in P1 (`player_private`, `consents`). | Open | |
| P4-3 | High | Payments: PayFast/Yoco/Ozow gateway or proof-of-payment upload; emailed receipts; reconciliation. | Webhook → `mark_order_paid()`. | Open | |
| P4-4 | High | Membership lifecycle: expiry cron, renewal reminders (30/7 day), renew flow, outstanding-fees report + CSV. | | Open | |
| P4-5 | Medium | Per-match availability (not per weekend). | | Open | |
| P4-6 | Medium | ICS calendar feeds per team + "add to calendar". | | Open | |
| P4-7 | Medium | WhatsApp share for selections/fixtures. | Deep links first; API later. | Open | |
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
