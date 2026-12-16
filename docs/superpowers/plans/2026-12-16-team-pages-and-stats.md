# Team Pages and Stats (checkpoint 2.3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each team has a public page, and visitors can narrow fixtures, results, statistics and the calendar feed to one team.

**Architecture:** The private innings views gain `team_id`; three public views group by player and team, per season and over all seasons (`season_id` null). Pages read `?team=<id>` and the filter is one shared component.

**Tech Stack:** Supabase views (pgTAP), Next.js 16, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Part B; checkpoint 2.3)

## Global Constraints

- Public names follow `junior_display`. A team page never lists its squad: a child under an age-group team would show their age group.
- Existing statistics do not change.
- Pages work without `?team=`, and with an unknown or malformed one.
- Retired teams keep their page, results and statistics; they are not offered for new fixtures.
- A club with one team sees no team filter.

## Review Focus

- A player who plays for two teams: each team's numbers are its own, and add up to the player's total.
- Statistics "all seasons" and one season are not counted twice.
- A team that was merged away: an old link or calendar subscription.
- Switching senior/junior while a team of the other kind is chosen.
- More than one page of players or matches.

---

### Task 1: Database

**Files:** Create `supabase/migrations/20261221000100_team_stats.sql`, `supabase/tests/database/370_team_stats.test.sql`. Modify `lib/database.types.ts`.

**Interfaces:** Produces public views `team_batting_stats`, `team_bowling_stats`, `team_fielding_stats`: the columns of the `competition_*` views with `team_id`, `season_id` in place of `competition_id`; `season_id` null = all seasons.

- [ ] pgTAP first (two teams, two seasons, a friendly, a junior under each display rule, anon access), implement, full suite, lint, types, commit. Compare every existing statistics view before and after on the season sample.

### Task 2: Filters

**Files:** Create `components/TeamFilter.tsx`. Modify `components/{Fixtures,Results,Stats}Content.tsx` and their pages, `lib/db/{club,cricket,stats}.ts`, `app/api/calendar.ics/route.ts`, `lib/calendar/events.ts`.

- [ ] `listPublicTeams(db)`; `?team=` on the three pages; the calendar feed takes `?team=` (400 malformed, 404 unknown) and its Subscribe link follows the filter.

### Task 3: Team pages

**Files:** Create `app/teams/page.tsx`, `app/teams/[id]/page.tsx`, `lib/team-record.ts`. Modify `lib/nav-links.ts`.

- [ ] `/teams` lists active teams; `/teams/[id]` shows next fixtures, recent results, this season's record, top batters and bowlers, calendar link; unknown id is 404. Menu and footer links.

### Task 4: Journeys and docs

- [ ] e2e as a visitor: team page → its fixtures, results, statistics and calendar, on a phone. Docs, full suites, fresh review.
