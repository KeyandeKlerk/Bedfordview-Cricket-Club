# Team Coaches (checkpoint 2.4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A club can limit each coach to their own teams, and hide children's and adults' private details from coaches who do not coach them.

**Architecture:** `team_staff` links a coach's account to teams. `club_settings.limit_coaches_to_teams` (default off) switches the limit on. Four functions answer every question (all teams or mine, my players, requests I may read, players I may edit); the row policies and RPCs call them, so the database refuses whatever the screens hide.

**Tech Stack:** Supabase (migration, pgTAP), Next.js 16, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (checkpoint 2.4). Decision of 2026-12-16: limit **and** hide.

## Global Constraints

- Off = exactly today's behaviour. Admins are never limited.
- Names stay visible, so a coach can still pick anyone.
- Scoring is a separate right: a coach who is also a scorer can score any match.
- The gallery, memberships, squads lists and announced teams stay readable club-wide.

## Rules when the limit is on

| A coach may | For |
|---|---|
| Add or change fixtures, pick and announce sides, abandon a match, save a squad | their teams |
| Send or change an availability request | requests to their teams only, never "everyone" |
| Link one of their matches to a request | any request whose answers they may read (next row) |
| Read availability answers | requests to everyone or to one of their teams, requests with one of their matches, and any answer of their own players |
| Read contact, medical, date of birth, age group, guardians, consents, reliability | their players: in the squad of one of their teams, or picked (not withdrawn) for one of its matches, in a season that is active or not yet over |
| Read selections with their withdrawal reasons | their matches, and their players |
| Add a player | anyone with a team |
| Change a player | their players, and players in no squad this season (new registrations) |

A coach without a team can do none of this until an admin gives them one; the screens say so.

A coach can still bring a player into view by picking them or adding them to their squad. Both are in the audit log. This follows from "can still pick anyone".

## Review Focus

- A fixture moved to another team, or linked to another team's request, to reach its players.
- A player who leaves the squad, or is withdrawn, or whose season ended: details close again.
- A coach who loses the coach role and gets it back: no old teams return.
- A guardian link that is hidden must not turn a child into "cannot be reached".
- The coach's own children and own profile stay visible to them as a parent and as a player.

---

### Task 1: Database

**Files:** Create `supabase/migrations/20261223000100_team_coaches.sql`, `supabase/tests/database/390_team_coaches.test.sql`. Modify `lib/database.types.ts`, `lib/audit/tables.ts`, `lib/db/errors.ts`.

**Interfaces:** Produces
- `public.team_staff (team_id, user_id)`; select: admin, and a coach's own rows; no client writes
- `public.save_team_coaches(team_id uuid, user_ids uuid[]) returns int` (admin; every account must hold `coach`, else `INVALID_INPUT`)
- `public.list_coaches() returns table (user_id uuid, name text, team_ids uuid[])` (admin)
- `public.my_coached_teams() returns uuid[]` (null = not limited)
- `public.my_editable_players() returns setof uuid`, `public.list_guarded_players() returns setof uuid` (coach)
- error `NOT_YOUR_TEAM` from `save_squad`, `save_selection`, `announce_selection`, `abandon_match`
- `merge_teams` carries coaches over; `export_my_data` gains `coached_teams`; `bootstrap_apply` accepts the setting

- [ ] pgTAP first for every row of the table, limit off and on, and every Review Focus line; implement; full suite, schema lint, types, commit.

### Task 2: Screens

**Files:** Create `lib/coach-teams.ts`, `components/NoTeamYet.tsx`. Modify `lib/db/{session,club,squads,people}.ts`, settings, teams, squads, new match, matches, selection, availability (list, form, detail) and both player screens.

**Interfaces:** `Session.coachedTeamIds: string[] | null` (null = not limited, also when it cannot be read: the database still refuses); `coachesTeam(session, teamId): boolean`; `ownTeams(session, teams)`.

- [ ] Admin: the switch under Settings; "Coaches" per team on the Teams page, with a warning naming coaches without a team while the limit is on.
- [ ] Coach: only their teams offered; other teams' matches and requests have no change buttons; other teams' players cannot be edited, with the reason; a clear message for a coach without a team.
- [ ] Selection: age groups are read again after saving, so the over-age warning appears for a player picked from elsewhere.

### Task 3: Journeys and docs

- [ ] e2e: the admin turns the limit on and gives the coach one team; the coach sees only that team, and cannot pick for another; the admin turns it off again.
- [ ] CLAUDE.md, roadmap status, full suites, fresh review.
