# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Cricket club web app (club-generic, white-label: club name/colours/contact come from `club_settings`) — a Next.js 16 + Supabase platform for managing matches, live scoring, player stats, club membership, availability tracking, team selection, shop and notifications.

## Commands

```bash
npm install               # Install dependencies
npm run dev               # Dev server at http://localhost:3000
npm run build             # Production build
npm run start             # Serve the production build
npm run lint              # ESLint (0 errors expected; CI gate)
npx tsc --noEmit          # Typecheck (CI gate)
npm run check:bundle      # After a build: fail if service-role code/keys reached .next/static (CI gate)
node scripts/backup.mjs   # Nightly per-club encrypted backups (dry run; --apply in CI); restore: scripts/restore-club.mjs + docs/RESTORE_RUNBOOK.md
```

### Test tiers
```bash
npx vitest run                                        # Unit: vitest projects "unit" (.ts, node) + "dom" (.tsx, jsdom); no database. `npm test` = watch mode
npx vitest run lib/cricket/__tests__/engine.test.ts   # One unit test file
npm run db:reset && npm run test:integration          # Integration: tests/integration/*.test.ts, lib/db against the local stack (serial)
npm run db:reset && npx playwright test               # E2E journeys against the REAL seeded local stack (no mocks)
npm run test:e2e:ui / test:e2e:report                 # Playwright UI / last HTML report
npm run db:test && npm run db:reset                   # pgTAP (resets WITHOUT seed), then restore the dev seed
```
- **Integration** (`vitest.integration.config.ts`) signs in as seeded personas via `tests/integration/helpers.ts` (`signInAs`, `anonDb`, `serviceDb`, `loadAdminEnv` — always the local stack from `supabase status`).
- **E2E** (`playwright.config.ts`) serves the app on **port 3100** (`next dev` locally; `npm run start` when `CI` or `E2E_PROD=1` — run `npm run build` first, with the local stack's `NEXT_PUBLIC_SUPABASE_*` values exported or in `.env.local`: they are fixed at build time) with env from `supabase status`, and reuses a healthy server already on :3100 outside CI. Only one `next dev` may run per checkout: if another is running, use `npm run build && E2E_PROD=1 npx playwright test`. `auth.setup.ts` signs every persona in through `/login` and saves `tests/e2e/.auth/<persona>.json` (gitignored); project `anon` runs `tests/e2e/anon/**`, each persona project runs `tests/e2e/<persona>/**` with that storageState (journeys open extra contexts via `authFile(persona)`; pass `ANON_STATE` for an anonymous context — `browser.newContext()` otherwise inherits the project's session). The suite is serial (`workers: 1`, no retries); mutating specs create fresh fixtures through `lib/db` (`tests/e2e/helpers/{db,cricket}.ts`), never mutate seeded rows, and restore any `club_settings` / `club_entitlements` they change. Auth emails go to the stack's Mailpit (`tests/e2e/helpers/mail.ts`). Wait on UI evidence, never fixed sleeps; the scorer's 400ms tap debounce is cleared with Playwright's clock (`tests/e2e/helpers/scorer-ui.ts`).

## Environment Setup

Copy `.env.local.example` to `.env.local` and fill in (locally: values from `npx supabase status`):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only; read only by `lib/supabase/admin.ts`)
- `NEXT_PUBLIC_SITE_URL` (e.g. `http://localhost:3000`; used for invite / reset links)
- `CSP_REPORT_ONLY` (optional; `1` = CSP report-only instead of enforced)
- `NEXT_PUBLIC_OPERATOR_CONTACT_EMAIL` (optional; operator contact in admin upgrade prompts)
- `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_CLUB_SLUG`, `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` (optional; Sentry is off without the DSN)
- `DEPLOYMENT_KIND=demo` (demo deployments only: demo banner; required by the nightly reset; the reset also empties the `gallery` and `payment-proofs` buckets when `DEMO_SUPABASE_URL` + `DEMO_SERVICE_ROLE_KEY` are set)

Local auth redirects for `http://localhost:3000` and `:3100` (e2e) are allow-listed in `supabase/config.jsonc`; confirmation and reset emails land in Mailpit (URL from `npx supabase status`).

### Database workflow (Supabase CLI)
Config is `supabase/config.jsonc` (CLI 3.4.0). Migrations are CLI-managed, never run by hand in the SQL Editor.
```bash
npm run db:start    # start local Supabase (Docker)
npm run db:reset    # re-apply all migrations + supabase/seed.sql (dev personas and fixtures)
npm run db:seed:season  # after db:reset, optional: overlay supabase/seed/season.sql (a played-out season, for looking at stats; not used by tests)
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
- P3 (`20261203…`): `000100_p3_entitlements` (`private.known_features()`; a trigger refuses unknown `club_entitlements.features` names with `INVALID_INPUT`, so a typo in `bootstrap_club` fails loudly), `000200_demo` (`club_entitlements.is_demo`; owner-only `private.reset_demo()` / `assert_demo()` for the nightly demo reset)
- P4 (`20261204…`): `000400_cleanup` (substitutes never bat/bowl, run-out second fielder credited, bounded rate-limit key), `000500_people_commerce_minors` / `000600_cricket_minors` / `000700_stats_minors` (deferred-minors sweep: anon has no `matches.created_by` — select `MATCH_COLUMNS`, never `*`; ball player refs must belong to the match; `release_scoring_lock` allowed while suspended; direct REST writes audited as `rest:<role>`; phases scale with overs via `private.over_phase`), `001200_competitions_admin_only` (competition writes are admin-only, like seasons and opponents), `001300_opposition_players` / `001400_opposition_xi` (a staff-only player list per opponent: `opposition_players` with `first_name` + `last_name` (both required; `name` generated), `match_players.opposition_player_id`; `write_xi` resolves each opposition entry by a usable id, else first name + surname case-insensitively (reuse, restore a removed one, or add), copies `name` to `display_name`, and removes entries a match created but no longer uses; a legacy single `name` splits on the last space; the opponent cannot change once the XI is linked; admin `rename_opposition_player` (`DUPLICATE_NAME`)), `001500_xi_substitute` (a 12th man per side: an XI entry with `is_substitute: true` is not counted in the XI, has no batting order, cannot be captain/keeper, and never bats or bowls but may field), `001000_competition_free_hit` (free hit after a no-ball is a playing condition: `competitions.free_hit_on_no_ball` (default on) fills a fixture inserted without it; the lock holder may change it with `set_match_free_hit` until the first ball, `MATCH_STARTED` after), `000800_club_asset_urls` (logo/favicon are uploaded to `club-assets` from `/admin/settings`; URLs must be https, or http on loopback for the local stack), `000100_email_outbox` (transactional email: `private.outbox` + `email-dispatch` cron via pg_net to Resend, or Mailpit locally; `private.configure_email` (postgres only, key in Vault); `notification_settings` + `set_email_notifications`; admin `email_delivery_status` / `list_email_failures` / `retry_email`; `create_order` now also queues the order confirmation), `000200_membership_lifecycle` (`membership-renewal-reminders` cron, expiry notice, `list_outstanding_fees`), `000300_popia` (`export_my_data`, `prepare_my_erasure`, service-role `erase_audit_subject`; consents trigger lets a giver's account be deleted)
- P4-5 (`20261205000200_availability_per_match`): `player_availability.id` + `match_id` (null = whole window, set = that match and wins for it; unique per (window, player) / (match, player)), `submit_match_availability`, view `match_availability` (effective answer per match; selection screen), per-match reminders and `player_reliability`
- P4-15 (`20261205000400_age_groups_safeguarding`): **age groups** from `player_private.date_of_birth`. Club settings (staff-only columns, not in the anon grant): `age_bands` (jsonb `[{label,under}]`, default U9/U11/U13/U15/U17/U19, validated by `private.valid_age_bands`; older = `Senior`), `age_cutoff_month`/`age_cutoff_day` (default 1 September; age is taken on the LATEST such date on or before the current season's start, `private.current_age_cutoff()`). `private.age_group(dob, cutoff, bands)` is the one source of truth (null DOB = null; a birthday ON the cutoff counts; born after the cutoff = youngest band); TS mirror `lib/age-groups.ts` (`ageGroupFor`, `ageGroupRank`, `ageCutoff`, `isOverAge`, `validateBands`), same cases in pgTAP `310` and `lib/__tests__/age-groups.test.ts`. Exposed only as `public.player_age_groups` (security_invoker over `player_private`: self, guardian, coach, admin; never DOB or age; `flag_mismatch` = DOB group vs `players.is_junior`; anon has no grant and no age group appears on any public page). `players.is_junior` stays the STORED flag (it drives `junior_display`, selection eligibility and RLS); the DOB never flips it, staff see a "Check junior flag" hint. `competitions.age_group` (optional band label, trigger-validated): the selection page WARNS (never blocks) about a selected player older than it. UI: age group badge + filter on `/admin/players` and the selection page (admin can set the DOB in the player edit modal; `setPlayerDateOfBirth`, an RLS table write, since `update_my_player_private` is self/guardian only), age group select on `/admin/competitions`, settings under `/admin/settings`. **Safeguarding**: `safeguarding_checks` (subject = an account `subject_user_id` OR a `volunteer_name`; `check_type` in `private.safeguarding_types()`: `police_clearance`, `nrso`, `child_protection_register`, `first_aid`, `coaching_accreditation`; reference, issued/expires (null expires = never), `verified_by`/`verified_on`, notes). RLS select: admin + the subject; writes only via admin RPCs `save_safeguarding_check` / `delete_safeguarding_check`; reads `list_safeguarding_overview` (admin; every coach + everyone with a check + volunteers, worst first) and `my_safeguarding_status` (own standing + club rules). Status is computed (latest check per type): `expired` > `missing` (a type in `club_settings.safeguarding_required_types`, default police/NRSO/CPR, never recorded) > `expiring` (<= 30 days) > `valid`. `require_safeguarding_for_junior_coaching` (default off) only WARNS (`components/safeguarding/SafeguardingWarning`, selection page of junior competitions and `/admin/availability`); the DB never blocks scoring or selection. Cron `safeguarding-reminders` (06:30): person (if an account) `safeguarding_expiring` -> `/dashboard/safeguarding`, every admin `safeguarding_admin` -> `/admin/safeguarding`, stages 30 / 7 / 0 (lapsed in the last 14 days), idempotent per check+stage+recipient; emailed via the outbox. POPIA: `export_my_data` gains `safeguarding_checks`; `prepare_my_erasure` deletes them (account deletion cascades); `audit.redact_pii` nulls reference/notes/volunteer_name on their audit rows. Setup step `safeguarding` (admin, only when the `juniors` feature is on). `bootstrap_apply` carries the new settings.
- P4-8 (`20261205000300_gallery`): `gallery_albums` (title, event_date, optional `match_id`, `is_published`), `gallery_photos` (alt text required, caption, `sort_order`, `is_published` default draft, width/height), `gallery_photo_players` (tags; staff-only table). ONE visibility rule, `private.gallery_photo_visible(photo)`: photo and album published AND every tagged player cleared (`private.gallery_player_cleared`: not archived, not a junior hidden by `junior_display`, LATEST `photo` consent not withdrawn, and for a junior given by one of their guardians) — used by the table policies, `public_gallery_photos` / `public_gallery_people` (names follow `junior_display`) and the storage policy. Staff (`coach`, admin implies) read everything via `gallery_tag_status` (is_cleared per tag). Files are in the PRIVATE `gallery` bucket as `<album>/<photo>.jpg` + `<album>/<photo>-thumb.jpg` (JPEG only, 4 MB); the app serves them through `GET /gallery/img/[albumId]/[file]`, which reads with the visitor's own session so the storage policy decides on every request (consent withdrawal takes effect on the next fetch; no signed URL or CDN copy outlives it). Writes are coach/admin RPCs `save_gallery_album`, `delete_gallery_album`, `add_gallery_photo` (checks both files exist; starts as a draft), `update_gallery_photo` (alt, caption, tag list), `set_gallery_photos_published`, `reorder_gallery_photos`, `delete_gallery_photo`; storage insert/update/delete policies are staff + `club_writable()`. Deleting a photo/album removes its files from the app (`lib/db/gallery.ts`; storage rows cannot be deleted from SQL). `export_my_data` gains `photo_tags`; `prepare_my_erasure` unpublishes the person's photos and deletes their tags. Module `media` since 1.3.
- Modules 1.1 (`20261216000100_modules`): `enabled_modules()` (anon), existing orders can be finished with the shop off, membership / safeguarding reminders stop with `shop` (since 1.2 `memberships`) / `juniors`
- Modules 1.2 (`20261217000100_memberships_module`): module `memberships`, apart from `shop`; `private.product_module(category)` decides which one a product belongs to, and `create_order` checks every line and the product write policies check every product against it; membership reminders, the expiry notice and "membership required for selection" follow `memberships`
- Modules 1.3 (`20261218000100_media_team_modules`): modules `media` (news, gallery; checked in `gallery_guard`, the `articles` write policies and `gallery_photo_visible`, so photo files are not served either) and `team_management` (availability, selection; checked in `record_availability`, `save_selection_impl`, `announce_selection_impl`, `respond_selection` and the availability policies). Scoring depends on neither
- Teams 2.1 (`20261219000100_teams`): `teams` (name unique per category, case and spaces ignored; `category`, optional `age_group`, `is_active`; admin writes, public reads), `team_competitions` (filled by a trigger when a match links the two; no client writes), `matches.team_id` NOT NULL, `matches.competition_id` nullable (null = friendly, shown as `competitionLabel()` from `lib/cricket/match-label.ts`). **Senior/junior comes from the team** (stats views' `team_category`, the selection rule, page filters via `match.team.category`), never from the competition. A match inserted without a team gets the only team entered in its competition, else the one named after it (`private.team_for_competition`). A friendly's playing conditions come from the fixture form (defaults T20, 20 overs, club XI size). `merge_teams(from, into)` (admin, same category) moves matches and removes the first. Age limit = `ageLimit(match)`: the competition's, else the team's
- Squads 2.2 (`20261220000100_squads`): `team_players` (team, season, player; written only by `save_squad`, coach; read by staff, the player and their guardians; no anon). A squad orders the selection list and decides who a request goes to; it never limits who can be picked. `availability_windows.team_ids` (null = everyone, fixed once sent; empty = its teams were deleted, asks nobody): `private.window_asks(window)` decides who is notified and reminded, `public.window_asked_players` is the same rule for the screens, read live, so a player added to the squad later is asked too. Not being asked never stops a player answering. With several teams in one request a player is asked about (and chased for) their own team's matches only: `private.match_asks`, mirrored by `askedMatches` (`lib/availability-asked.ts`). `save_squad(…, expected)` applies only the difference from the squad the coach was looking at, so two coaches do not undo each other. **Juniors may be selected for senior teams** (badge "Junior playing up"); adults never for junior teams. `merge_teams` takes squads and open requests along
- Team stats 2.3 (`20261221000100_team_stats`): views `team_batting_stats`, `team_bowling_stats`, `team_fielding_stats` per player, team and season; **`season_id` null = all seasons** (always filter one or the other, or rows count twice). Public pages read teams through `listPublicTeams` / `getPublicTeam` (no age group) and never list a squad; a junior team's leaders follow the protection setting (below)
- Follow-ups (`20261222000100_team_follow_ups`): a player added to a squad is told at once about its open requests (`private.notify_squad_additions`, from `save_squad`; not those already asked through another team, or who answered). `public_selections` returns a hidden junior as a row without `player_id` or `position` (shown as "Junior player")
- Protecting children (`20261222000200_junior_protection`): ONE setting with three steps, `club_settings.junior_display`: `full` = off (the default for a new club; a running club kept its choice), `first_name_initial` = level 1 (no player lists by junior team or league), `hidden` = level 2 ("Junior player" on scorecards and team sheets, in no list, profile or statistic). `private.hide_junior_lists()` applies the list rule in the `competition_*` and `team_*` stats views; `lib/junior-protection.ts` mirrors it for the screens. Coaches and admins always see the lists. Photo consent is separate and always applies
- Team coaches 2.4 (`20261223000100_team_coaches`): `team_staff` (team, coach account; written only by admin `save_team_coaches`; removed with the coach role, carried by `merge_teams`) and `club_settings.limit_coaches_to_teams` (default **off = every coach works with every team**; admins never limited; scoring is a separate right and not limited). On: fixtures, squads, selection, abandon (`NOT_YOUR_TEAM`) and availability requests for their own teams only (never "everyone"); `player_private`, guardians, consents, age groups, reliability and `selections` rows (withdrawal reasons) of their own players and matches only = in the squad of one of their teams, or picked and not withdrawn for one of its matches, in an active or unfinished season. Names, squads, memberships and the gallery stay club-wide, so anyone can still be picked. A coach may change their own players and those in no squad (new registrations). Rules live in `private.coaches_all`, `coached_team_ids`, `coached_player_ids`, `coach_editable_player_ids`, `coached_window_ids`, `coaches_audience`: **a new coach rule must use these, not `has_capability('coach')`**, and test `coaches_all()` before a team id (a team made in the same statement is not visible to the others). Screens: `Session.coachedTeamIds` (null = not limited) with `lib/coach-teams.ts`, `components/NoTeamYet.tsx`
- Matches and scoring modules 1.4 (`20261224000100_matches_scoring_modules`): modules `matches` (fixtures, results, teams, squad, `/matches/[id]`, calendar feed; admin seasons, teams, competitions, grounds, opponents, matches) and `scoring` (`/live`, `/stats`, `/records`, the scorer, scorecards). **A module may need another** (`private.module_needs()`, mirrored by `needs` in `lib/modules.ts` and `MODULE_NEEDS` in `scripts/lib/modules.mjs`): `scoring` and `team_management` need `matches`, `professional_scoring` and `analytics` need `scoring`; a broken combination is refused (`INVALID_INPUT`). Scoring off: no new match can be started, one under way is finished (the score page lets it through). **Result by hand**: `record_match_result(match_id, result)` (coach of the team / admin, start time passed, never a match that was scored, is cancelled or is open for scoring; can be corrected) sets `matches.our_score` / `their_score` (short texts, shown by `components/MatchScores`, never in statistics); form `app/admin/matches/_components/ResultForm.tsx`. Without `matches` the home page (`app/_home/`) shows products and news
- School wording 3.1 (`20261225000100_client_type`): `club_settings.client_type` (`club` default, `school`; manifest `clientType`, or "This site is for" in Settings) changes **words only**. One list, `lib/wording.ts` (`org`, `person`, `people`, `join`, …): server `getWords()` (`lib/wording-server.ts`, from the cached branding), client `useWords()`. Never write "club", "member" or "player" into a screen about people or the organisation; use the list, or neutral words ("us", "an admin"). "Player" stays on scorecards, teams, squads and statistics. `lib/__tests__/wording.test.ts` fails on a fixed "club" in a screen
- P2a app switch-over (`20261202…`): `000100_app_switchover` (`create_my_player`, `award_penalty_runs` + `penalty_awards`, `list_audit_events`, anon opener columns), `000200_stats_extras` (over scoring, wicket breakdown, over consistency, fielding impact views), `000300_club_contact` (`club_settings.address`, `social_links`), `000400_article_meta` (`cover_image_alt`, `meta_description`), `000500_scoring_extras` (`revise_innings`, `list_scorers`, `my_pending_handover`, scorer read of players)

`supabase/seed.sql` is local/dev only (never used by provisioning). It creates confirmed users `admin@`, `coach@`, `scorer@`, `shop@`, `player@`, `guardian@` `local.test` (password `Password123!`), 14 players (2 juniors), a season, competition, ground, two opponents, one completed match scored through the real RPCs, one upcoming fixture with an open availability window, and two products. `supabase/seed/season.sql` (`npm run db:seed:season`, not in `sql_paths`) renames the club, players, opponents, grounds and competitions to realistic ones (Bedfordview Cricket Club), replaces the scripted match, and adds 25 completed matches across 2025/26 and 2026/27, simulated ball by ball (seeded random) through the real scoring RPCs, plus 10 players, named opposition squads, availability, selections, memberships, products and match reports.

### Granting roles
Roles are independent **capabilities** in `user_roles`: `admin`, `coach`, `scorer`, `shop`. There is no hierarchy; `admin` implies all. `guardian` is a relationship (`player_guardians`), and `player` means a linked `players.user_id`, not a role. `admin`/`shop` require an `aal2` session when `club_settings.require_admin_mfa` is on (default off).

The first admin is created by `private.bootstrap_club(settings jsonb, admin_user_id uuid)` (service role only). After that, admins grant and revoke through RPCs (callable from SQL with an admin JWT):
```sql
select public.grant_role('<auth-user-uuid>', 'coach');
select public.revoke_role('<auth-user-uuid>', 'coach');
```
The last admin cannot be removed (`LAST_ADMIN`). `public.my_capabilities()` returns the caller's capabilities. Do not write to `user_roles` directly.

## Architecture

**Stack:** Next.js 16 App Router (Turbopack), React 19, TypeScript, Supabase (PostgreSQL + Auth + Realtime + Storage)

**Supabase clients (`lib/supabase/`):**
- `browser.ts` — `createBrowserDb()` for client components (also the anon RPCs `create_order` guest, `get_order_by_token`, `submit_enquiry`, so rate limits key on the visitor's IP)
- `server.ts` — `createServerDb()` cookie-bound client for server components, layouts and route handlers (`server-only`)
- `admin.ts` — `createAdminDb()` service-role client; **only** imported by `lib/db/admin/*` (ESLint `no-restricted-imports` enforces it)

**Data layer (`lib/db/`) — the only place that builds Supabase queries.** Pages/components call typed per-domain functions that take a `Db` client:
- `club.ts` (settings, entitlements/`hasFeature`, seasons, teams, competitions, grounds, opponents) · `people.ts` (squad via `public_players`, players admin, `player_private`, `createMyPlayer`, dependants, claims, consents, roles) · `cricket.ts` (fixtures/results, scorecards, live matches, balls, `subscribeMatch`) · `stats.ts` (stats/analytics views) · `availability.ts` (windows, responses, selection, reliability, membership status) · `commerce.ts` (products, orders + lifecycle RPCs, memberships, CSV rows) · `content.ts` (articles, notifications + `subscribeNotifications`, enquiries, image upload) · `scoring.ts` (lock, setup, `recordBall`, undo/correct, revise, end/complete, handover, `getScorerSessionId`) · `audit.ts` (`list_audit_events`) · `admin/accounts.ts` (service role: list/invite/delete accounts)
- `errors.ts` — `DbError` with a `DbErrorCode` per P1 error code (+ `UNKNOWN`, `IN_USE`); `toDbError`, `unwrap`, `isDbError`, `userMessage(code)`. **All user-facing error copy lives here.**
- `paging.ts` — every list paginates with `.range()` (`PAGE_SIZE` 100; per-match lists larger)
- `session.ts` — `getSession(db)` → `{ userId, email, capabilities, playerId, dependantIds }`; `hasCapability`, `requireCapability`, `listMyRoles` (raw roles, for MFA)
- `action-result.ts` — `ActionResult` / `actionFailure` for server actions
- Anon reads of `club_settings`, `innings`, `ball_events` list columns explicitly (column-level grants: `select('*')` is 42501). Public names only via `public_players` / `public_match_players` / `public_player_names`.

**Dialogs:** never `window.confirm`/`alert`. Use `useConfirm()` (`components/ui/ConfirmDialog.tsx`) for confirmations and `DialogFrame` / `useDialogA11y` (`components/ui/`) for modals: focus moves in, Tab is trapped, Escape closes and focus returns to the opener.

**Session & capabilities in the UI:** the root layout loads the session + club settings + club status server-side and mounts `components/layout/SessionProvider.tsx` → `useSession()`, `useClub()` (name, colours, contact), `useClubStatus()` (`readOnly` when the club is `suspended`; every write control is disabled with `READ_ONLY_HINT`; `ClubStatusBanner` shows the banner). Admin sections are defined in `lib/auth/sections.ts` (`ADMIN_SECTIONS`, `navSectionsFor`, `canAccessPath`, `mfaRedirectNeeded`); each section layout calls `guardSection(key)` from `lib/auth/guard.ts` (404 when not permitted). `lib/auth/safe-next.ts` validates `?next=` redirects.

**Other key lib files:**
- `lib/cricket/types.ts` — BallEvent, MatchPlayer, InningsState etc. · `engine.ts` — computeInningsState, computeStrikeAfterBall, totalBallRuns, bowlerRuns · `validators.ts` — validateBall (client-side; authoritative validation is `record_ball`) · `phases.ts` — detectPhase · `commentary.ts` — ball text from structured fields (anon never reads `commentary`) · `reportGenerator.ts` · `partnerships.ts` · `dls.ts`
- `lib/offline/queue.ts` — offline ball queue (Dexie IndexedDB, memory fallback): `enqueueBall`, `flushQueue(db, matchId, sessionId, hooks)` (replays `record_ball`, idempotent on ball id; hooks `onRecorded` / `onConflict` / `onLockLost` / `onError`; pauses on `NOT_LOCK_HOLDER`), `pendingCount`, `listQueued`, `resequenceQueue` (only after `onConflict`), `clearQueue`. Annotations travel in the ball payload; annotating a ball that already synced uses `correctBall` (online only).
- Offline app shell: `public/sw.js` (registered by `components/scorer/useOfflineShell.ts`, production builds only) caches the scorer page network-first and `/_next/static` cache-first; nothing else. Served offline it adds `<meta name="offline-shell">`, and the page then starts from `lib/offline/snapshot.ts` (the last synced state, saved by ScorerShell) plus the queue. A device that held the lock keeps scoring offline (`unconfirmed` lock, confirmed on reconnect). Balls queued while another session held the lock are discard-only on `SEQUENCE_CONFLICT`. Sign-out clears the cached pages and snapshots. `SessionGuard`/`SessionProvider` never treat "offline" as signed out
- `lib/share/text.ts` (pure, unit-tested share text: `fixtureShareText`, `selectionShareText`, `resultShareText`, `whatsappUrl`; dates in the club timezone from `ClubIdentity.timezone`) · `lib/share/metadata.ts` (`matchMetadata`) · `components/share/` (`ShareLinks`: wa.me link + Web Share + Copy; `FixtureActions`, `SubscribeCalendar`, `AnnouncedXi`, `MatchShare`) · `getAnnouncedXi` in `lib/db/availability.ts` (public names only, so junior display rules apply) · `lib/site-url.ts` (`siteOrigin`)
- **Modules** (`lib/modules.ts`, roadmap `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md`): the one list of switchable modules (`MODULES`, `ModuleKey`, labels, neutral copy, `upgradeMailto`; mirrors `private.known_features()` and `KNOWN_FEATURES` in `scripts/lib/modules.mjs`, parity-tested). Which are on comes from the public RPC `enabled_modules()` (visitors cannot read `club_entitlements`), read once per request by `lib/modules-server.ts` `getEnabledModules()` (never cached across requests) and given to client components by `useModules()`; `moduleOn(enabled, key)` (a list of keys = any one; `SELLING` = shop or memberships, for the shop page, products, orders and bank details) treats an unreadable list as everything on (the database still refuses with `FEATURE_DISABLED`). Menus: `lib/nav-links.ts` (public), `module` on `ADMIN_SECTIONS` via `lib/auth/nav-sections.ts`, `app/dashboard/_lib/links.ts`. Pages: wrap in `components/ModuleGate.tsx` (after `guardSection`): staff see `FeatureUnavailable`, everyone else gets 404. Off never blocks finishing existing work: orders already placed can be paid, fulfilled, cancelled, refunded and have proof uploaded, and order pages and `/admin/orders` are never gated. Off also stops the module's reminder jobs. **To add a module:** a migration replacing `known_features()` that also sets the key true for existing clubs, `MODULES`, `KNOWN_FEATURES` and the right `BUNDLES` (`scripts/lib/modules.mjs`), its links/sections/gates, and `assert_writable('<key>')` on its writes
- **Bundles** (`scripts/lib/modules.mjs`, 1.5): a fleet manifest names `entitlements.bundle` (`store`, `scoring`, `school`, `club`, `club_pro`) and/or `features` (which win; without a bundle every module must be stated). `npm run fleet:modules -- fleet/clubs/<slug>.json` shows how a live client differs from its manifest; `--apply` with `PROVISION_CONFIRM=<slug>` writes the switches only
- `lib/onboarding.ts` + `lib/db/setup.ts` (`getSetupCheckData`, `getSetupAdminFacts`): the new-club checklist on `/admin/setup`, the admin hub banner and the coach dashboard card, from real state (logo, contact email, staff grants, bank details when the shop or memberships are on, season, competitions, opponents, players, fixture, availability window); steps are filtered to what the viewer can act on
- `lib/observability/sentry.ts` + `instrumentation.ts` / `instrumentation-client.ts`: Sentry (`@sentry/nextjs`) only when `NEXT_PUBLIC_SENTRY_DSN` is set; tag `club` = `NEXT_PUBLIC_CLUB_SLUG`; no PII (cookies, auth headers, user dropped; `token`/`code`/`token_hash` query params redacted); the ingest origin is added to the CSP `connect-src`
- `lib/club-branding.ts` — `getClubBranding()` (name, colours, logo, favicon for the root layout) cached across requests with `unstable_cache` (tag `club-branding`, 5 min); `/admin/settings` save calls the `refreshClubBranding` server action (`updateTag`). Rendering stays per request (session + CSP nonce); the root layout keeps `force-dynamic` so a swallowed `cookies()` error can never prerender a page without a session
- `lib/club-status.ts` (banner + read-only state), `lib/club-colour.ts`, `lib/csv.ts` (formula-injection guard + BOM), `lib/content/sanitize.ts`, `lib/stats/formatters.ts`, `lib/stats/types.ts`

**Data flow:** Server components (`force-dynamic`) read through `lib/db` with `createServerDb()`; client components use `createBrowserDb()` + `lib/db` in effects. Writes are RPCs (or column-granted table writes) from the browser client under the user's session; the only API route is `GET /api/orders/export` (CSV, shop/admin). Privileged account admin runs in server actions through `lib/db/admin/accounts.ts`.

**Auth & roles:** Supabase Auth (email/password, email confirmation on; `/auth/confirm` handles PKCE `code` and `token_hash` links for sign-up and recovery; `/forgot-password` → `/reset-password`). Independent capabilities `admin`, `coach`, `scorer`, `shop` (no hierarchy; admin implies all) from `my_capabilities()`. New adults create an inactive player profile from `/dashboard` (`create_my_player`) that a coach/admin activates; guardians add children on `/dashboard/family`. Admin TOTP MFA screen at `/admin/mfa` (enforced only when `club_settings.require_admin_mfa`).

**Proxy (`proxy.ts`, Next 16's middleware):** Runs on all non-static routes. Refreshes the session cookie (`getUser()`), sets `x-pathname` for server layouts, sets a per-request nonce `Content-Security-Policy` (`lib/security/csp.ts`; Next stamps the nonce on its scripts; `CSP_REPORT_ONLY=1` sends it report-only; styles stay `'unsafe-inline'`), and redirects anon users away from protected prefixes (`/admin`, `/dashboard`, `/availability`, `/selection`, `/notifications`, `/claim-profile`) to `/login?next=<path>`. **Critical:** pass Supabase's cookie options unchanged — do NOT force `httpOnly: true`. There is no auth bypass.

**SessionGuard (`components/layout/SessionGuard.tsx`):** Client component mounted in admin and dashboard layouts. Validates the session on mount and redirects to `/login` on `SIGNED_OUT`.

**Database tables (`public`, all RLS-enabled, FKs indexed, audited):**
- Club: `club_settings` (branding, bank details, order prefix, junior display, MFA/membership flags), `club_entitlements` (plan, features, billing status — writable by `service_role` only)
- People: `user_roles`, `players` (public identity), `player_private` (email/phone/DOB/medical — self, guardian, coach, admin only), `player_guardians`, `player_claims`, `player_claim_invites`, `consents`
- Cricket: `seasons`, `teams`, `team_players` (staff, self, guardian), `team_competitions`, `team_staff` (admin, own rows), `competitions`, `grounds`, `opponents`, `opposition_players` (staff only), `matches`, `match_players`, `innings`, `ball_events`
- Availability/selection: `availability_windows`, `player_availability`, `selections`
- Commerce: `products`, `orders`, `order_items`, `memberships`
- Safeguarding: `safeguarding_checks` (admin + subject only)
- Content/comms: `articles`, `notifications`, `enquiries`, `gallery_albums`, `gallery_photos`, `gallery_photo_players`
- `private` schema (no client access): `scoring_sessions`, `rate_limits`, `undone_balls`; audit log lives in the `audit` schema.

**Write model:** clients do not write cricket, order, claim, availability or selection state directly. They call `public` RPCs (SECURITY INVOKER wrappers over SECURITY DEFINER functions in `private`) which re-check identity/capability, billing state and entitlements. Errors are `P0001` with the code in the message (`NOT_AUTHENTICATED`, `FORBIDDEN`, `CLUB_SUSPENDED`, `FEATURE_DISABLED`, `RATE_LIMITED`, `NOT_FOUND`, `INVALID_INPUT`, `LAST_ADMIN`, `INVALID_TRANSITION`, `DEADLINE_PASSED`, `NOT_LOCK_HOLDER`, `LOCK_HELD`, `SEQUENCE_CONFLICT`, `INNINGS_NOT_IN_PROGRESS`, `INVALID_BALL`, `MATCH_STARTED`, `MATCH_COMPLETED`, `MEMBERSHIP_REQUIRED`, `CLAIM_EXISTS`, `NOT_YOUR_TEAM`). A `suspended` club is read-only except `mark_notifications_read`, consent withdrawal and auth.

**Public RPCs:**
- Roles/club: `grant_role`, `revoke_role`, `my_capabilities`, `list_audit_events` (admin), `rename_opposition_player` (admin), `merge_teams` (admin), `record_match_result` (coach), `save_team_coaches` / `list_coaches` (admin), `my_coached_teams`, `my_editable_players`, `list_guarded_players` (coach)
- People: `export_my_data`, `prepare_my_erasure` (POPIA; erasure finishes in `lib/db/admin/accounts.ts` `eraseOwnAccount`), `update_my_player_private`, `add_dependant`, `give_consent`, `withdraw_consent`, `submit_claim`, `cancel_claim`, `review_claim`, `invite_dependant_claim`, `create_my_player` (adult self-profile, inactive until approved)
- Scoring: `acquire_scoring_lock`, `renew_scoring_lock`, `release_scoring_lock`, `request_handover`, `accept_handover`, `start_match`, `amend_match_setup`, `start_innings`, `record_ball`, `undo_last_ball`, `correct_ball`, `end_innings`, `declare_innings`, `complete_match`, `abandon_match`, `award_penalty_runs`, `revise_innings`, `list_scorers`, `my_pending_handover`, `set_match_free_hit`
- Availability/selection: `save_squad` (coach), `submit_availability` (whole window), `submit_match_availability` (one match), `save_selection`, `announce_selection`, `confirm_selection`, `withdraw_selection`
- Commerce: `list_outstanding_fees` (shop/admin), `create_order`, `get_order_by_token` (guest lookup; returns NULL for unknown tokens), `mark_order_paid`, `fulfil_order`, `cancel_order`, `refund_order`
- Safeguarding: admin `list_safeguarding_overview`, `save_safeguarding_check`, `delete_safeguarding_check`; any signed-in `my_safeguarding_status`
- Gallery (coach/admin): `save_gallery_album`, `delete_gallery_album`, `add_gallery_photo`, `update_gallery_photo`, `set_gallery_photos_published`, `reorder_gallery_photos`, `delete_gallery_photo`
- Comms: `submit_enquiry`, `mark_notifications_read`, `set_email_notifications`; admin `email_delivery_status`, `list_email_failures`, `retry_email`

**Views (all `security_invoker`):**
- Public-safe names: `public_players`, `public_match_players`, `public_selections`, `public_player_names` — junior display follows `club_settings.junior_display` (`full | first_name_initial | hidden`, default `full`); anon-facing code must never join `players` directly
- Scoring/live: `live_match_state`, `match_scoring_status`, `batting_scorecard`, `bowling_scorecard`
- Stats: `career_*`, `season_*`, `competition_*`, `team_*` (batting/bowling/fielding), `player_reliability` (coach/admin), `player_membership_status`
- Analytics: `batter_bowler_matchups`, `phase_batting_stats`, `phase_bowling_stats`, `partnership_stats`, `dismissal_analysis`, `scoring_intent`, `bowling_pair_stats`
- People: `player_age_groups` (staff/guardian/self: group + rank + `flag_mismatch`, no DOB)
- Gallery: `public_gallery_photos` (visible photos only, for everyone incl. staff), `public_gallery_people` (tagged names of visible photos, junior rule applied), `gallery_tag_status` (staff: tag + is_cleared)
- `audit_events` (admin)

**Scheduled jobs (pg_cron, defined in migrations):** `email-dispatch` (every minute), `availability-deadline-reminders` (hourly), `membership-renewal-reminders` (daily, 30/7 days), `membership-expiry`, `billing-suspend-after-grace`, `scoring-session-reaper`, `rate-limit-cleanup`, `audit-retention`. Every job body sets `app.source` so the audit log attributes service/cron writes.

## Identity Bridge (players ↔ auth.users)

`players.user_id` links cricket identities to login accounts. A member either creates a profile (`/dashboard` → pending until a coach/admin activates it on `/dashboard/players` or `/admin/players`) or claims an existing one on `/claim-profile` (`submit_claim`; reviewed in `/admin/users`). Guardians manage children on `/dashboard/family` (`add_dependant` → pending activation; `invite_dependant_claim` lets an older child claim their own login).

## Styling

**Design system:** Deep navy background (`#050c1a`), blue accent (`#2563eb`, `#3b82f6`), sky highlight (`#38bdf8`). Fonts: `Syne` (display/headings) + `Outfit` (body) via Google Fonts. Full-page blue mesh grid via `body::before`. CSS variables in `app/globals.css` `:root`. Utility classes (`.btn`, `.badge`, `.card`, `.table`, `.container`, `.grid-*`) defined globally. Page-specific styles use scoped `<style>` tags. Mobile-first, breakpoints at 768px/900px.

**Legacy alias:** `--lime` is mapped to `--blue-mid` in globals.css to avoid breaking scorer components that still reference it.

## Routes

### Public
- `/` — Homepage (fixtures/results preview, season wins from structured `result_type`)
- `/fixtures` (`?category=junior`), `/results`, `/results/[id]` — scorecard, FoW, match report article
- `/matches/[id]` — real-time public scorecard (Realtime `subscribeMatch` + poll + `visibilitychange` refetch; follows the active innings)
- `/live` — live matches by match status (`in_progress`/`innings_break`), 30s poll, chase target from the server
- `/teams`, `/teams/[id]` — active teams; one team's next fixtures, results, season record, top batters and bowlers, calendar. `/fixtures`, `/results`, `/stats` take `?team=<id>` (`components/TeamFilter`; unknown = no filter)
- `/stats`, `/stats/[id]`, `/players/[id]`, `/records`, `/squad` (`public_players`)
- `/analytics`, `/analytics/match/[id]` — gated by the `analytics` entitlement; in the public menu while the module is on
- `/fixtures` also has Subscribe (webcal + copy URL, follows the category) and a per-fixture Add to calendar / Share menu (`components/share/FixtureActions`); `/matches/[id]` has the same for upcoming matches plus the announced team (`AnnouncedXi`) and Share result / score once played; `/selection/[matchId]` and the coach's select page share the fixture / announced team. Open Graph tags on `/matches/[id]` and `/results/[id]` (`lib/share/metadata.ts`)
- `/news`, `/news/[slug]` — articles (cover alt + meta description)
- `/privacy` — the club's POPIA privacy notice (templated from club settings; `PRIVACY_NOTICE_VERSION` in `lib/privacy.ts`)
- `/shop` (products + memberships; `/membership` redirects here), `/shop/order/[id]`, `/membership/order/[id]` (member orders), `/order?token=` (guest order via `get_order_by_token`, shows EFT bank details)
- `/contact` (`submit_enquiry`; honeypot), `/gallery` (published albums with something visible), `/gallery/[id]` (album grid + keyboard lightbox, tagged names; links to the match), `/gallery/img/[albumId]/[file]` (image proxy, see P4-8; a match page shows a Photos link via `MatchPhotosLink`)
- `/junior/*` → redirect to the category-filtered public pages
- `/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/confirm`

### Admin (`app/admin/layout.tsx` + per-section `guardSection`; nav filtered by capability)
- admin: `/admin/users` (accounts, roles, claim approvals), `/admin/settings`, `/admin/setup`, `/admin/seasons`, `/admin/teams` (add, edit, retire, merge, coaches), `/admin/competitions`, `/admin/grounds`, `/admin/opponents`, `/admin/news`, `/admin/audit`, `/admin/enquiries`, `/admin/safeguarding`
- admin: `/admin/safeguarding` (register of checks per coach/volunteer, record/edit/remove, history)
- coach: `/admin/matches/day` (Fixture day 3.2: one date, a row per team; shared opponent/ground/time/side with per-row overrides, pure state in `lib/fixture-day.ts`; saved as ONE multi-row insert so all or none; playing conditions for both fixture forms come from `lib/cricket/fixture-input.ts`)
- coach: `/admin/squads` (`?team=`; tick a team's players for a season, copy last season's), `/admin/gallery`, `/admin/gallery/[id]` (albums; multi-file upload resized in the browser to 2000px + 480px thumb JPEG, EXIF dropped; alt text, caption, tags, publish, order, delete), `/admin/players`, `/admin/availability`, `/admin/availability/[id]`, `/admin/matches/new`, `/admin/matches/[id]/select`
- scorer: `/admin/matches` (list), `/admin/matches/[id]/score` (ScorerShell)
- shop: `/admin/orders` (lifecycle + CSV export), `/admin/products`, `/admin/memberships` (outstanding fees + CSV)
- any signed-in user with a capability: `/admin` hub, `/admin/mfa`

### Member
- `/dashboard` — hub (create profile card, live match, fixtures, membership), `/dashboard/family`, `/dashboard/players` (coach/admin squad + approvals), `/dashboard/privacy` (consents, own details, data export, delete account), `/dashboard/safeguarding` (your own checks, read-only; coaches get a tile)
- `/availability/[windowId]`, `/selection/[matchId]`, `/notifications`, `/claim-profile`

### Redirects
- `/match/[id]/live` → `/matches/[id]`; `/match/[id]/score` → `/admin/matches/[id]/score`; `/admin/profile/claim` → `/claim-profile`

### Notification Bell
`components/layout/NotificationBell.tsx` — keyed on the auth user id; `subscribeNotifications` Realtime + unread count. Rendered by `Nav` for any signed-in user, in one row with the menu button (`tests/e2e/admin/nav-phone.spec.ts`); the scorer page has no nav, so no bell.

### API Routes
- `GET /api/calendar.ics` — public iCalendar feed (P4-6): fixtures from 60 days back onwards, all statuses (`STATUS:CANCELLED` when cancelled); `?category=senior|junior`, `?competition=<uuid>`, `?team=<uuid>` (404 unknown), `?match=<uuid>` (single-event download, 404 unknown). Anon client, explicit columns, no cookies; `s-maxage=600`. Builders in `lib/calendar/ics.ts` (escaping, CRLF, 75-octet folding, UTC times) and `lib/calendar/events.ts` (stable UID `match-<id>@<site host>`, SEQUENCE from `updated_at`, duration estimated from overs, Google Calendar link, `calendarPath`/`webcalUrl`)
- `GET /api/health` — uptime probe (no-store)
- `GET /api/orders/export?from&to` — orders CSV (shop/admin; dates validated). Everything else is RPCs from the browser or server actions.

## Edge Functions

**All retired.** `supabase/functions/` is empty. Notifications are created in the database (`private.notify`, with `idempotency_key` in the format `{type}:{entity_id}:{user_id}` to prevent duplicates; selection keys also carry the announcement version) by triggers/RPCs (availability window created, selection announced or removed, match completed) and pg_cron jobs. Order-paid membership activation happens inside `mark_order_paid`; ball validation lives in `record_ball`. Every notification is also emailed (unless the user turned emails off on `/notifications`) through the transactional outbox: rows in `private.outbox` written in the same transaction, sent every minute by `private.dispatch_outbox()` (pg_cron `email-dispatch` + pg_net; Resend batch API, Mailpit locally via `supabase/seed/local-email.sql`). Email is off until the operator runs `private.configure_email` (provisioning does it from the manifest's `email` block). Notification links live in `lib/notifications.ts` and are mirrored by `private.notification_path` (change both).

## Professional Scoring Mode

Matches have a `scoring_mode` column (`'club' | 'professional'`). Set per match at creation; defaults come from `club_settings.default_scoring_mode` (`club` | `professional`; professional needs the `professional_scoring` entitlement, enforced in `record_ball`).

**Club mode:** standard ball-by-ball scoring, no annotation panel.

**Professional mode:** after each ball, a bottom-sheet `BallAnnotationPanel` appears (always skippable). Contains:
- `WagonWheelPicker` — tap-on-SVG field; stores raw normalised coordinates (`wagon_x`, `wagon_y` in -1 to 1)
- `PitchMapPicker` — tap-on-SVG pitch; snaps to `pitch_length` × `pitch_line` cell
- `ShotTypePicker`, `BowlingTypePicker`, `QualityPicker`
- RHB/LHB toggle — mirrors wagon wheel off-side shading and pitch column order for left-handed batters

The panel is a `DialogFrame`: Escape (like the overlay and both Skip buttons) = Skip. Save closes it at once; the annotation is applied locally and persisted in the background (a slow `correct_ball` never holds the panel or acts on a later ball).

**Persistence:** bowling type and batter handedness are remembered per player for the match session (`bowlerTypeMap`, `batterHandednessMap` in ScorerShell, keyed by match_player_id).

**End-of-over:** in professional mode the change-bowler prompt is deferred until after the annotation panel is dismissed (via `changeBowlerPending` flag).

**Offline annotation safety:** the annotation rides in the queued ball's payload while the ball is still in the offline queue; once the ball has reached the server the annotation is applied with `correct_ball` (online only).

## Scorer Shell (`components/scorer/ScorerShell.tsx`)

Phase state machine driven by `lib/cricket/phases.ts`:
`setup_teams` → `toss` → `select_openers` → `scoring` → `innings_break` → `match_complete`

**Team setup (`TeamSetup`, step 1/3):** one screen with a tab per side (`<name> n/xi`, ✓ when complete); captain and keeper selects at the top of each tab (only that side's ticked players; unticking or renaming clears them; (C)/(†) shown on the rows); the tab bodies are `SetupBccXi` / `SetupOppXi`, which report their XI upward (`onChange`) and stay mounted while hidden, so switching tabs loses nothing. Lists are alphabetical by first name; the order ticked is the batting order (coach's order first). Opens on the opposition tab when our XI is already full. `Continue to toss →` needs both sides complete; one line says what is missing. Captain/keeper are keyed by `pickKey` (`components/scorer/pickKey.ts`); their (C)/(†) marks are read out to screen readers as descriptions. A 12th man: tick one more than the XI and choose them in the `12th man` select (shown only then); sent as `is_substitute`, kept out of the opener lists. Typed names are trimmed and inner spaces collapsed; one full name = one person, however it is split into first name and surname. Amending after the start re-opens it and continues to openers. Redesign spec for the rest of the flow: `docs/superpowers/specs/2026-12-04-scoring-flow-redesign-design.md`.

**Opposition XI from the opponent's list:** the scorer page passes the opponent's player list (`listOppositionPlayers`) to the team screen's opposition tab: returning players are ticked, new ones typed as first name + surname (a typed player on the list ticks them). Picked players are sent with `opposition_player_id` and both names, so a stale list falls back to the names on the server. The list rides in the page, so the offline shell has it. Admins rename/remove/restore entries on `/admin/opponents` (Players (n)).

**Pre-population from selections:** if the coach selected an XI via `/admin/matches/[id]/select`, the scorer page pre-checks those players; otherwise the active roster. XI size comes from the match (2–15); a short side is allowed.

**Setup and scoring go through RPCs** (`start_match` with both XIs + toss, `amend_match_setup` before the first ball, `start_innings`, `record_ball`, `end_innings`, `complete_match`, `revise_innings` for DLS/overs) under the `scorer` capability and the scoring lock. The lock lifecycle lives in `components/scorer/useScorerLock.ts`: acquire on mount, heartbeat (~30s), release on `pagehide`, revive a lapsed lock, read-only `lock-banner` when another session holds it (with "Accept handover" when one is offered via `my_pending_handover`). A refused write (`NOT_LOCK_HOLDER`) pauses the offline queue and drops to read-only (no retry loop). The `sync-chip` shows unsynced balls (retry/discard when attention is needed).

**Responsive layout** (pure UI; recording handlers, lock, queue and validators unchanged): `ScorerTopBar` (status bar `← Matches` · `● Online · all saved` / `N to sync` (online only; offline the banner says it), then the match card `score-header`: competition · overs and ● Live, the batting side's row highlighted, the other side `Yet to bat` / `Target T`, one `chase-line`: chase from `lib/cricket/chase.ts` or run rate, `Free hit next ball`, `Last over`, DLS; under 760px tall the bar row, competition and other-side rows drop out and ← moves into the card) · `ScoringLayout` (upright = one column; two columns when `TWO_COLUMN_QUERY` = width ≥ 640px and aspect ≥ 6/5; Match | Scorecard tabs, and their tab/tabpanel roles, only while `TABLET_SIDEWAYS_QUERY` (width ≥ 900 and height ≥ 600) matches) · `MatchPanel` (left column, may scroll internally: event line (last wicket, or a new bowler coming into the attack), `Batting [⇅ Swap] R B 4s 6s SR` and `Bowling O M R W Econ` tables, This over; Econ and the event line hide on the smallest phones) · `ScoringPad` (box size depends only on the viewport, banners never move it; never scrolls) · `RunsPickerSheet` (the 5+ button: 5, 6 all run, 7) · the pad (`RunButtons`, `ExtrasRow`): extras `Wide · No ball · Bye · Leg bye · 5+`, runs `0 Dot · 1 Single · 2 Two · Undo` / `3 Three · 4 Four · 6 Six · WICKET` (accessible names `"4 Four"`; e2e `tap(page, '4')` maps digits via `RUN_KEY`), bottom row `Scorecard · Edit ball` (the ball picker) `· ⚙ Match options`; Penalty runs (rare) is the first entry under Match options. Every pad key ≥ 44px and no label clipped (layout spec). No page scroll on 320×568 up to 1024×768. While the scorer is open `html`/`body` are screen-tall: with everything fixed the document was 0px and iOS 26 Safari painted only the pad (the layout spec checks the height).
- `UndoButton variant="key"` (pad, top of the right column; a disabled key before the first ball) confirms first with its own inline "Yes, undo" / "Keep" group covering its row (dropped while undo is unavailable, e.g. offline); tests that undo add one confirm click.
- ⇅ Swap (`strikeSwap` in ScorerShell): the key of the last ball (or `start:<innings id>`) when tapped; while that is still the last ball the striker and non-striker are swapped, so exactly the next ball records it. Cleared once a ball is recorded or queued (a refused ball keeps it), by a successful undo, or a correction; kept in localStorage (`bcc-scorer-swap:<match>`) so a reload keeps it. Disabled read-only, while saving, with a lone batter or a prompt open.
- Prompts (`PlayerSelectModal`): suggested pick first and chosen, the rest alphabetical, blocked rows disabled with the reason, a confirm button naming the player (`Send in …`, `… to bowl`, `… to open`; e2e `choosePlayer`). Next batter = lowest batting position not yet batted; end of over N (N ≥ 2) suggests the bowler of over N − 1 when they bowled all of it and are not blocked or just bowled; bowler rows show `O-M-R-W · N left`. The wicket confirm reads the dismissal back (`Out — c Botha b Adams`).
- `ScorecardPanel`: a dialog on phones (swipe down closes), a tab on tablets sideways; built from the local state (`lib/cricket/localScorecard.ts`) so it works offline, with an offline line for other innings.
- `WicketModal` shows `TOP_DISMISSALS` (bowled, caught, lbw, run out) first; the rest behind `More…`.
- Offline, the scoring screen shows one `offline-banner` line (OFFLINE · N unsynced (`sync-chip`) · saved on this device, or the reopened-offline `offline-note`); the full sync chip returns when it has actions (attention, or another scorer holds the match).
- Openers (both innings, `OpenersPicker`): `On strike` / `Non-striker` / `Opening bowler` rows, each opening the pick sheet (`Choose Opener`, `Select Bowler`); batting positions 1 and 2 are preselected (`resolveOpeners`: a chosen opener stays while still in the XI), the bowler is not; `Start Scoring →` needs a connection.
- Innings break (`InningsBreakFlow`): summary card (`<side> innings`: total, top score, best bowling, extras, from `lib/cricket/inningsSummary.ts`), target card (`<side> need T to win`, overs and rate, `Rain? Revise target (DLS) →` reveals the DLS panel whatever the first innings' length), `View full scorecard`, `Start <side>'s innings →` → openers.
- Match complete: ending (`Review result`) or declaring innings 2 does **not** call `complete_match`. The review (`Result` region) shows the provisional result (`provisionalResult`), the chase and innings 2's top score / best bowling, `View full scorecard`, `Correct a ball before finishing` (ball picker → `correct_ball`, allowed on a closed innings while the match is in progress) and `Finish match and publish result` (`complete_match`; online with write access only, the reason shown otherwise). A correction that leaves the chase short of a natural end shows a warning (the closed innings cannot reopen). A reload before finishing lands on the review; once finished, the server's `result_text` is shown.
- E2E: `tests/e2e/scorer/scorer-layout.spec.ts` (layouts, no scroll, tabs; every iPhone SE…17 Pro Max upright, full screen and with Safari's bars, offline with unsynced balls) and `scorer-screens-fit.spec.ts` (setup, innings break, dialogs fit 320px).

**Scoring lock (server-enforced):** one session per match, held in `private.scoring_sessions` (not on `matches`). `acquire_scoring_lock(match_id, session_id)` uses `auth.uid()` and the `scorer` capability; the lock expires after 2 minutes without `renew_scoring_lock` (heartbeat ~30s); a reaper job clears stale rows. Setup and scoring RPCs raise `NOT_LOCK_HOLDER` / `LOCK_HELD`. Handover: `request_handover` then `accept_handover`. `record_ball` is idempotent on the client-generated ball `id` and takes an `expected_sequence`; a stale one raises `SEQUENCE_CONFLICT`. Undo/correction go through `undo_last_ball` / `correct_ball`; `complete_match` / `abandon_match` finish the match.

## Availability & Selection Flow

1. **Coach/admin creates a window** → `availability_windows` row (per season, with a deadline) → a database trigger notifies active players, or only the squads of the chosen teams (`team_ids`)
2. **Players submit** → `submit_availability(window_id, player_id, status, note)` for the whole window, or `submit_match_availability(window_id, player_id, match_id, status, note)` per fixture (a window with 2+ matches shows a card per match; the per-match answer wins; `/admin/availability/[id]` tabs per match; the selection page uses `match_availability`); guardians act for their dependants; `DEADLINE_PASSED` after the deadline; window/player are immutable once set
3. **Reminders** → `availability-deadline-reminders` pg_cron job notifies non-responders ahead of the deadline
4. **Coach selects XI** → `save_selection(match_id, picks)` (coach/admin; per-club `require_membership_for_selection` can raise `MEMBERSHIP_REQUIRED`, overridable with an audited reason)
5. **Coach announces** → `announce_selection(match_id)` notifies selected players; anon sees announced selections only via `public_selections`
6. **Players confirm/withdraw** → `confirm_selection` / `withdraw_selection`; locked once the match starts
7. **Scorer opens match** → `start_match` takes the two XIs (club players by `player_id`, opposition by name)

## Live Page Notes

Live state comes from `live_match_state` / `match_scoring_status` via `lib/db/cricket.ts` (`listLiveMatches`, `getInningsStates`). If a match is missing from `/live`, check `matches.status` (`in_progress` / `innings_break`), that the scorer holds the `scorer` capability (`select public.my_capabilities()`), and the lock.

## Key Cricket Logic

- `totalBallRuns(ball)` = runs_off_bat + extras_runs
- `bowlerRuns(ball)` = 0 for bye/leg_bye/penalty; runs_off_bat + extras_runs for wide/no_ball
- Per-ball rules mirror the server rule functions (`private.is_legal_delivery`, `counts_as_ball_faced`, `is_team_wicket`, `is_bowler_wicket`, `bowler_runs`, `breaks_maiden`); `lib/cricket/__tests__/rules-parity.test.ts` runs the engine against `supabase/tests/fixtures/cricket_rules.json` (the same fixture as pgTAP) — change both together
- Dismissal rules (which dismissals a wide / no-ball / bye / free hit allows, bowler and team credit, fielder required) are one table: `supabase/tests/fixtures/laws_dismissals.json`. `lib/cricket/__tests__/laws-matrix.test.ts` checks `validateBall`, `allowedDismissals` and the engine against every cell; `supabase/tests/database/041_laws_matrix.test.sql` (generated: `node scripts/gen-laws-tests.mjs`, and the vitest test fails while it is stale) checks `private.dismissal_rule` (record_ball's dismissal checks, migration `20261204001100`) and the credit functions. Change a rule: edit the table, regenerate, then fix whichever side fails
- `isNonDelivery(ball)` (penalty, retired hurt/out, timed out) = never a ball, never faced, never rotates strike; `isLegalDelivery` = not a non-delivery, wide or no-ball
- No-ball byes: `noball_runs_type` `'bye' | 'leg_bye'`, `extras_runs` = 1 + byes; only the 1 is the bowler's; crossing uses `physicalRuns`
- End-of-over swap only on a legal delivery; + odd runs = net cancel (original striker faces next over)
- Overs are derived from legal deliveries (server rule `legal_balls / 6`), not the stored `over_number` (a queued ball's is a placeholder)
- All out = `allOutWickets({ sideSize, lastManStands })` (batting side's non-substitute players − 1, or − 0 with last man stands); with last man stands the lone batter keeps strike and the departed partner is the `non_striker_id` placeholder (`loneBatter`)
- `nextBallIsFreeHit` = last ball was a no_ball; it only counts when the match plays free hits (`matches.free_hit_on_no_ball`, from the competition, changeable on the toss step until the first ball)
- Byes / leg-byes / penalties do not break a maiden (MCC Laws)

## Dependencies

- `dexie` — IndexedDB wrapper for offline queue
- `swr` — React data fetching (available)
- `vitest`, `@vitejs/plugin-react` — unit test framework
- `@playwright/test` — e2e journeys against the local Supabase stack
