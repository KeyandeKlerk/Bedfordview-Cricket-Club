# Fixture Day (roadmap 3.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [x]`) syntax.

**Goal:** Enter a whole Saturday at once: one date, a row per team, saved together.

**Architecture:** A page at `/admin/matches/day`. The rules that turn a competition (or a friendly's conditions) into a fixture move out of the single-fixture page into `lib/cricket/fixture-input.ts`, used by both. Saving is one multi-row insert, so either every fixture is created or none is; the existing row policies decide who may create what. No migration.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Stage 3)

## Global Constraints

- Owner's decision, 2026-12-16: the opponent can differ per team.
- A coach limited to their teams sees only those teams.
- Lists alphabetical by name. Every control at least 44px tall; usable at 320px wide.

## Decisions

| Question | Decision |
|---|---|
| Shared values | Opponent, ground, start time and home or away at the top fill every row; a row can change its own, and then keeps it |
| Which rows are saved | The ticked ones; a row shows its choices only while ticked |
| Competition | The one the team is entered in for the season when there is exactly one; otherwise the row asks (or Friendly) |
| Friendlies | 20 overs, the club's XI size; change details later on the fixture |
| A team that already plays that day | A note on the row; saving is still allowed (a festival has several games) |
| New opponent | Can be added from the page, and is then chosen at the top |
| After saving | The match list |

## Review Focus

- A row keeps its own opponent after the shared one changes.
- One bad row: nothing is saved, the message names the team.
- Changing the date after the "already plays" notes were loaded.
- A double tap on Save.
- A team entered in a competition of another season.

### Task 1: Shared fixture rules

**Files:** Create `lib/cricket/fixture-input.ts` with tests. Modify `app/admin/matches/new/page.tsx`, `lib/db/cricket.ts`.

**Produces:** `playingConditions(competition: Competition | null, friendly: { overs: number; players: number; maxOvers: number | null; lastManStands: boolean })`; `createFixtures(db: Db, rows: FixtureInput[]): Promise<void>` (one insert); `listMatchesOn(db: Db, fromIso: string, toIso: string)` returning `team_id` and opponent name.

- [x] Tests for both kinds; the single-fixture page tests stay green.

### Task 2: The page

**Files:** Create `app/admin/matches/day/page.tsx`, `app/admin/matches/day/layout.tsx`, `lib/fixture-day.ts` (pure row state), tests for both. Modify the match list (a "Fixture day" button).

**Produces:** `type DayRow = { teamId: string; on: boolean; opponentId: string | null; groundId: string | null; time: string | null; side: 'home' | 'away' | null; competitionId: string }` (null = the shared value); `resolveRow(row, shared)`; `rowProblem(row, shared, competitions): string | null`.

- [x] Tests: shared values and overrides; the problem text names the team; defaults for one, none and several competitions; limited coach; saving once.

### Task 3: Journey, docs, review

- [x] `tests/e2e/coach/fixture-day.spec.ts`: three teams, two opponents, one day; all appear on `/fixtures`.
- [x] CLAUDE.md, roadmap, full suites, one fresh review.
