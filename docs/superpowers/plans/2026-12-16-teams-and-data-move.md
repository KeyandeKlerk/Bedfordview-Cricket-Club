# Teams and Data Move (checkpoint 2.1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Teams exist in their own right, every match belongs to one, a competition is optional, and admins can tidy up the teams made from today's competitions.

**Architecture:** `matches.team_id` is never empty. Senior/junior comes from the team everywhere it came from the competition. When a match arrives without a team (the old app during a rollout, scripts), a trigger picks it the way the data move does, so "a competition is a team" keeps working until the club tidies up.

**Tech Stack:** Supabase (migration, pgTAP), Next.js 16, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Part B; checkpoint 2.1)

## Global Constraints

- No match, scorecard or statistic changes in the move: every stats view returns the same rows before and after.
- One team per competition name and category, across seasons.
- Migrations are applied before the app: the old app must keep creating fixtures against the new schema.
- Adults stay ineligible for junior teams, and juniors for senior teams, until 2.2.
- Admins manage teams; everyone can read them.

## Review Focus

- A friendly (no competition) on every page that shows a match: lists, live, scorecard, result, calendar, share text, image, selection, availability, scorer.
- Category filters on fixtures, results, stats and the calendar feed include friendlies.
- A friendly inherits playing conditions from club settings, not from nothing.
- Merging teams while one of their matches is being scored.
- Two competitions whose names differ only by case or spaces become one team.

---

### Task 1: Tables, data move, merge

**Files:** Create `supabase/migrations/20261219000100_teams.sql`, `supabase/tests/database/350_teams.test.sql`. Modify `lib/database.types.ts`.

**Interfaces:** Produces
- `public.teams (id, name, short_name, category 'senior'|'junior', age_group, sort_order, is_active, created_at, updated_at)`, unique on normalised name + category
- `public.team_competitions (team_id, competition_id)`, filled when a match links the two
- `matches.team_id uuid not null` (insert and upcoming-only update grants as `competition_id`); `matches.competition_id` nullable
- `public.merge_teams(from_team_id uuid, into_team_id uuid) returns int` (admin; same category only; returns matches moved)
- every stats view and the selection rule: `team_category` from `teams.category`

- [ ] pgTAP first: the move (one team per name and category across seasons; case and spaces), old-style insert without a team, friendly with defaults, neither team nor competition refused, stats identical for a club match, friendly counted in career and season stats, merge (moves, refuses other category / itself / non-admin, during a live match), permissions, anon reads teams.
- [ ] Compare every stats view before and after the migration on the seeded season.
- [ ] Full pgTAP, schema lint, types, commit.

### Task 2: Data layer and match pages

**Files:** Modify `lib/db/{club,cricket,availability}.ts`, `lib/calendar/events.ts`, `lib/share/*`, every page reading `competition.category`.

**Interfaces:** Produces `Team`, `listTeams`, `createTeam`, `updateTeam`, `deleteTeam`, `mergeTeams`; `MatchWithRefs.team: Team` and `.competition: Competition | null`.

- [ ] Types first: make `competition` nullable and let the typechecker list the places; a unit test per shared helper for a friendly; "Friendly" shown where a competition name was.

### Task 3: Teams screen and fixture form

**Files:** Create `app/admin/teams/{layout,page}.tsx`. Modify `lib/auth/sections.ts`, `app/admin/matches/new/page.tsx`, `lib/onboarding.ts`, `lib/db/setup.ts`.

- [ ] Admin screen: add, edit, retire, delete (only when unused), merge with confirmation naming the number of matches. A "Review your teams" hint when two teams share a category.
- [ ] Fixture form: team first, then competition or "Friendly" (format and overs shown only then).
- [ ] e2e: admin merges two teams; coach makes a friendly, it is scored, and shows on fixtures, results and the junior/senior filter.
- [ ] Docs, full suites, fresh review.
