# School Wording (roadmap 3.1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [x]`) syntax.

**Goal:** A school sees "school" and "learner" where a club sees "club" and "player", with no change for clubs.

**Architecture:** One setting, `club_settings.client_type` (`club` default, `school`), read with the branding. One word list, `lib/wording.ts`; server components call `getWords()`, client components `useWords()`. Shared library copy (errors, module names, consents) is made neutral instead, so it needs no setting.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Stage 3)

## Global Constraints

- Owner's decision, 2026-12-16: "learner" on staff screens about people and on sign-up; "player" stays on scorecards, teams and statistics.
- Code names (`club_settings`, `useClub`, routes, storage buckets) do not change.
- A club's screens keep their present words, except the neutral library copy.
- Names the client typed (club name, product names, articles) are never rewritten.

## Decisions

| Question | Decision |
|---|---|
| Who sets it | The client manifest (`clientType`), and an admin in Settings ("This site is for"); it changes words only |
| "Join the Club" | School: "Sign up" |
| "Club Kit", "Club Shop", "Club Records" | School: "School …" |
| Opponents | "The clubs you play against" becomes "The sides you play against" for everyone |
| Privacy notice | Uses the word list; the meaning and version do not change |
| Emails and notifications | The one that says "a club admin" becomes "an admin" for everyone |

## Review Focus

- A cached page keeps the old word after the setting is saved.
- "A school" / "an admin": articles and plurals stay correct.
- A school's scorecard says "learner" by mistake, or its people list says "player".
- The setting cannot be read: the site says "club" and still works.

### Task 1: Setting and word list

**Files:** Create `supabase/migrations/20261225000100_client_type.sql`, `supabase/tests/database/410_client_type.test.sql`, `lib/wording.ts`, `lib/wording-server.ts`, `lib/__tests__/wording.test.ts`. Modify `lib/db/club.ts`, `lib/club-branding.ts`, `components/layout/SessionProvider.tsx`, `app/layout.tsx`, `scripts/lib/provision.mjs`.

**Produces:** `type ClientType = 'club' | 'school'`; `wordsFor(type: string | null | undefined): Words` with `org`, `Org`, `person`, `Person`, `people`, `People`, `join`; `getWords(): Promise<Words>`; `useWords(): Words`; manifest field `clientType`.

- [x] Tests: unknown or missing type = club words; anon reads `client_type`; only `club` / `school` accepted; only an admin changes it; `bootstrap_apply` carries it and keeps it when absent; a manifest with another value is refused.

### Task 2: Screens

**Files:** the pages and components that say "club" or "member" to a person (home, register, sign in, menu, contact, records, gallery, shop, teams, privacy, dashboard, admin setup, settings, squads, teams, players); `lib/errors.ts`-style shared copy made neutral in `lib/db/errors.ts`, `lib/modules.ts`, `lib/club-status.ts`, `lib/privacy.ts`.

- [x] A test lists the source lines that still hold a fixed "club" in user-facing text and fails on any not on its short allow-list.
- [x] Staff people screens (`/admin/players`, `/dashboard/players`, family, setup step) use `person` / `people`.

### Task 3: Journey, docs, review

- [x] `tests/e2e/admin/school-wording.spec.ts`: an admin switches to school; visitor sees "School" and "Sign up", no "club" on the main public pages; scorecard still says "Batter" and "Bowler"; switching back restores the words. Restores the setting afterwards.
- [x] CLAUDE.md, roadmap status, full suites, one fresh review.
