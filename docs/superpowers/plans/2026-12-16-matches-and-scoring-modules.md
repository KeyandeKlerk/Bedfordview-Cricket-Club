# Matches and Scoring Switches Implementation Plan (roadmap 1.4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client can be sold a store with no cricket pages, or fixtures and results without live scoring.

**Architecture:** Two new keys in the existing module registry, `matches` and `scoring`, with "needs" rules enforced by a trigger on `club_entitlements`. Pages, menus and the home page read the registry. A coach can enter a result by hand through one new RPC, which is how results get in when scoring is off.

**Tech Stack:** Next.js 16, Supabase (RLS, RPCs, pgTAP), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Part A, rules 1 to 7)

## Global Constraints

- Needs: `scoring` needs `matches`; `professional_scoring` and `analytics` need `scoring`; `team_management` needs `matches`. Broken = `INVALID_INPUT`.
- The migration sets both keys true for every existing client.
- Off means: no menu link, public page 404, staff see `FeatureUnavailable`, writes raise `FEATURE_DISABLED`.
- Nothing is deleted. A match in progress can be scored to its end with `scoring` off.
- Plain language in all copy; no `window.confirm`; queries only in `lib/db`.

## Decisions

| Question | Decision |
|---|---|
| What belongs to `matches` | `/fixtures`, `/results`, `/teams`, `/squad`, `/matches/[id]`, calendar feed; admin seasons, teams, competitions, grounds, opponents, matches |
| What belongs to `scoring` | `/live`, `/stats`, `/records`, player statistics, the scorer, the scorecard part of a result page |
| Players list for staff | Stays (people are core) |
| Entering a result by hand | Coach or admin, with `scoring` on or off, for a match whose start time has passed and that has no innings. Can be corrected the same way. Never for a match that was scored |
| Scores by hand | Two optional short texts, for example `150/6 (20)`; they are shown, and never enter statistics |

## Review Focus

- A module is switched off while a match is being scored: the scorer finishes it.
- A result is entered by hand while someone else starts scoring: one of the two is refused.
- A store-only home page shows no empty "0 wins" figures and no cricket links.
- An operator switches `matches` off but leaves `scoring` on: refused with a message naming both.
- A hand-entered result is shared, in the calendar and on the team's season record.

### Task 1: Keys and needs rules

**Files:** Create `supabase/migrations/20261223000100_matches_scoring_modules.sql`, `supabase/tests/database/390_matches_scoring_modules.test.sql`. Modify `lib/modules.ts`, `scripts/lib/modules.mjs` and their parity tests.

**Produces:** `ModuleKey` gains `'matches' | 'scoring'`; `MODULES[].needs?: ModuleKey`; `missingNeeds(features): { key, needs }[]` in `scripts/lib/modules.mjs`; trigger function `private.check_module_needs()`.

- [ ] Tests fail first: both keys known; existing clients have both true; each of the four broken combinations raises `INVALID_INPUT`; `missingNeeds` agrees with the trigger for all 512 combinations of the nine keys.
- [ ] Bundles: `store` = shop, memberships; `scoring` = matches, scoring; `school` and up add both. A manifest that breaks a rule is refused before anything is written.
- [ ] Run: pgTAP and `npx vitest run scripts lib`. Expected: PASS. Commit.

### Task 2: The database refuses what is off

**Files:** same migration and test file.

**Produces:** policies on `matches`, `seasons`, `competitions`, `grounds`, `opponents`, `teams` (insert, update, delete) also require `feature_enabled('matches')`; `start_match_impl` and `acquire_scoring_lock_impl` require `scoring` unless the match is `in_progress` or `innings_break`.

- [ ] Tests fail first: each write refused with its module off; a match in progress is scored, corrected and completed with `scoring` off; everything is readable again when switched back on.
- [ ] Run pgTAP. Expected: PASS. Commit.

### Task 3: A result entered by hand

**Files:** same migration; `lib/db/cricket.ts`; `app/admin/matches/_components/ResultForm.tsx` with a test; `app/results/[id]/`.

**Produces:** columns `matches.our_score`, `matches.their_score` (text, at most 30 characters, anon may read); RPC `record_match_result(match_id uuid, result jsonb)` with `{ result_type, winning_side, margin_runs, margin_wickets, our_score, their_score }`; `recordMatchResult(db, matchId, input)`.

- [ ] Tests fail first: coach yes, scorer and member no; a future match, a scored match and a match with a live scoring lock refused; result text worded as for a scored match; correcting replaces it; players in an announced team are notified once.
- [ ] The form: who won, by how many runs or wickets, or tie / draw / no result / abandoned; optional scores. The result page shows the scores and no empty scorecard.
- [ ] Run pgTAP and `npx vitest run app/admin/matches app/results`. Expected: PASS. Commit.

### Task 4: Menus, pages and the home page

**Files:** `lib/nav-links.ts`, `lib/auth/sections.ts`, `app/dashboard/_lib/links.ts`, `lib/onboarding.ts`, layouts with `ModuleGate` for each page in the table above, `app/page.tsx` split into `app/_home/*`, `app/api/calendar.ics/route.ts`.

- [ ] Tests fail first: links and sections for store-only, fixtures-only and everything; setup steps follow the modules; the calendar feed is 404 with `matches` off.
- [ ] Home page: with `matches` off it shows the club, then products or memberships, then news when on, then contact; with `scoring` off it has no live or statistics links.
- [ ] Run `npx vitest run` and lint. Expected: PASS. Commit.

### Task 5: Journeys and docs

**Files:** `tests/e2e/admin/modules-matches.spec.ts`, `tests/integration/match-result.test.ts`, `CLAUDE.md`, the roadmap's status table.

- [ ] Store-only: visit every public page and the home page, at phone size. Fixtures-only: a coach enters a result; a visitor sees it on Results, the team page and the home page.
- [ ] Full suites, then one fresh review of the branch; fix Critical and Important with failing tests first. Push.
