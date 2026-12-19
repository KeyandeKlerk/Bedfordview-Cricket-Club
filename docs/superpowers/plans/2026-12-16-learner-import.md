# Learner Import (roadmap 3.3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [x]`) syntax.

**Goal:** An admin adds a whole school's learners and squads from a spreadsheet; each guardian confirms by email, and staff see who has not.

**Architecture:** The browser reads the file (CSV, or cells copied from Excel or Google Sheets), shows every row with its problems, and sends the good list to one RPC that adds everyone or no one. `guardian_invites` holds who still has to answer, matched to an account by its confirmed email address. `players.awaiting_consent` hides a learner from visitors until a guardian agrees.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Stage 3)

## Global Constraints

- Owner's decision, 2026-12-16: the guardian confirms by email; the learner stays protected until then; staff see who is outstanding.
- Only an admin imports and sees guardians' addresses. Needs the `juniors` module.
- A guardian's email shows a child's first name only. Nothing about a child is shown before sign-in with that confirmed address.
- No new dependency. No `.xlsx` reading: "Save as CSV" or copy and paste (the page says so).

## Decisions

| Question | Decision |
|---|---|
| Columns | First name, Surname, Date of birth, Team, Guardian email; found by their headings, in any order; Team and Guardian email may be empty |
| Dates | `2012-03-05`, `2012/03/05`, `5/3/2012`, `5 Mar 2012`; day before month; shown as "5 March 2012" to check |
| Protected | Active, in squads, can be picked and scored. Visitors see "Junior player", no profile, no statistics, no photos, whatever the club's own setting |
| Who waits for consent | Imported learners under 18. 18 and over are added as adults and need no guardian |
| Someone already here | Same name (case and spaces ignored) and same or no date of birth: used again, squad and missing date added. Never hidden again, and no invitation when they have a guardian |
| Several children | One email per address, naming each child |
| The guardian says no | Recorded; the learner stays protected; staff see "Declined" |
| Reminders | By hand: per learner, or everyone outstanding not emailed in the last 24 hours |
| Size | 500 rows a time |

## Review Focus

- The same file imported twice adds nobody and sends nothing new.
- Two learners with the same name and different dates of birth.
- An address typed wrongly: the admin can correct it, and the old address loses access.
- Excel in South Africa saves CSV with semicolons, and adds a byte-order mark.
- Emails switched off: guardians can still sign up with that address; the page says no emails went out.

### Task 1: Database

**Files:** Create `supabase/migrations/20261226000100_learner_import.sql`, `supabase/tests/database/420_learner_import.test.sql`.

**Produces:** `import_learners(season_id uuid, learners jsonb) returns jsonb {added, matched, squads, invited, emailed}`; `list_guardian_invites()`; `invite_guardian(player_id uuid, email text)`; `remind_guardians() returns int`; `my_guardian_invites()`; `accept_guardian_invite(player_id uuid, relationship text, version text)`; `decline_guardian_invite(player_id uuid)`; column `players.awaiting_consent`.

- [x] Tests for each decision above, rights, all-or-nothing, and that visitors see nothing of a waiting learner in players, scorecards, team sheets, statistics or photos.

### Task 2: Reading the spreadsheet

**Files:** Create `lib/learner-import.ts` with tests.

**Produces:** `parseSheet(text: string): string[][]`; `readLearners(text: string, teams, today): { rows: ImportRow[]; missing: string[] }`; `ImportRow { line, first_name, last_name, date_of_birth, team_id, team_name, guardian_email, problems: string[], notes: string[] }`.

### Task 3: Screens

**Files:** Create `app/admin/players/import/`, `app/admin/players/guardians/`, `components/dashboard/GuardianInvites.tsx`. Modify `lib/db/people.ts`, the players page, the dashboard and family pages.

### Task 4: Journey, docs, review

- [x] `tests/e2e/admin/learner-import.spec.ts`: paste a sheet, import, the guardian signs up from the email, agrees, and the learner's name appears to visitors.
- [x] CLAUDE.md, roadmap, full suites, one fresh review.
