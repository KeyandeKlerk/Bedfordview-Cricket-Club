# Squads and Selection (checkpoint 2.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each team has a squad per season, juniors can be picked for senior teams, and availability can be asked of chosen teams only.

**Architecture:** `team_players` links a team, a season and a player. A squad orders the selection list and decides who an availability request goes to; it never limits who can be picked. `availability_windows.team_ids` is null for everyone (as today) or lists the teams asked; one database function, `private.window_asks(window)`, decides who is asked and every reader uses it.

**Tech Stack:** Supabase (migration, pgTAP), Next.js 16, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Part B; checkpoint 2.2)

## Global Constraints

- Adults are never eligible for junior teams. Juniors are eligible for senior teams, with a visible "junior playing up" note.
- Junior names on public pages follow the player, whichever team they play for.
- A player can be in several squads. A squad never blocks a pick.
- Existing availability windows keep asking everyone.
- Coaches and admins manage squads; team management off closes them.

## Review Focus

- A player who was not asked: no notification, no reminder, not in the non-responder list, and not marked down in reliability.
- A player in two asked teams, or a guardian of two asked children, is notified once.
- A player added to a squad after the request went out is reminded and can answer.
- A team merged or deleted while a request to it is open.
- A junior in a senior side with `junior_display` hidden: announced team, scorecard and statistics still hide them.

---

### Task 1: Database

**Files:** Create `supabase/migrations/20261220000100_squads.sql`, `supabase/tests/database/360_squads.test.sql`. Modify `lib/database.types.ts`, `lib/audit/tables.ts`.

**Interfaces:** Produces
- `public.team_players (team_id, season_id, player_id)`, primary key on all three; select for signed-in staff, the player and their guardians; no anon access
- `public.save_squad(team_id uuid, season_id uuid, player_ids uuid[]) returns int` (coach; replaces the squad; an adult in a junior team is `INVALID_INPUT`)
- `availability_windows.team_ids uuid[]` (null = everyone), insert grant only
- `private.window_asks(window_id uuid) returns setof uuid`, used by the created notice and the reminders (`player_reliability` only counts answers given, so it needs no change); view `public.window_asked_players (window_id, player_id)` for the screens
- `merge_teams` also merges squads and rewrites `team_ids`; deleting a team removes it from `team_ids` (an empty list asks nobody)

- [ ] pgTAP first for every line above and every Review Focus line, implement, full suite, schema lint, types, commit.

### Task 2: Screens

**Files:** Create `app/admin/teams/[id]/squad/{layout,page}.tsx`, `lib/db/squads.ts`. Modify `lib/selection.ts`, the selection screen, the availability form and detail pages, `app/dashboard/_lib/loadDashboard.ts`.

- [ ] Squad screen (coach and admin): season choice, tick list by first name, copy last season's squad.
- [ ] Selection: the team's squad first under its own heading, then everyone else; "Junior playing up" on a junior in a senior match.
- [ ] Availability request: "Everyone" or chosen teams, with how many players will be asked and a warning at none.
- [ ] Dashboard and the non-responder list show only those asked.

### Task 3: Journeys and docs

- [ ] e2e: coach sets a squad, asks that team only, one player is asked and another is not, a junior is picked for a senior match and shows correctly in public.
- [ ] Docs, full suites, fresh review.
