# Media and Team Management Switches (checkpoint 1.3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client can run without news and gallery (`media`), and without availability and selection (`team_management`).

**Architecture:** Two more module keys on the 1.1 registry. The database refuses at the functions every write already passes through (`gallery_guard`, `record_availability`, `save_selection_impl`, `announce_selection_impl`, `respond_selection`) and in the table policies; pages use `ModuleGate`.

**Tech Stack:** Supabase (PostgreSQL, pgTAP), Next.js 16, React 19, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Part A, checkpoint 1.3)

## Global Constraints

- Existing clients keep both: the migration sets both keys to `true` for every client.
- Off means: no menu link, "not found" for the public, staff told it is a plan matter, writes raise `FEATURE_DISABLED`, its reminders stop.
- Scoring never depends on either module: a match can be created, set up and scored with both off.
- Photos are not served while `media` is off, even from a direct image address.
- Data is kept; export, erasure and consent withdrawal ignore switches.

## Review Focus

- Media off: a direct link to a photo file, and a match report shown inside a result page.
- Team management off with a team already announced: the match page shows no team, and the scorer can still start the match.
- A photo-consent withdrawal or an account erasure while media is off still works.
- Team management off during an open availability window: no reminder, and the window is usable again once it is back on.
- A new client without team management: the setup checklist can reach 100%.

---

### Task 1: Database

**Files:** Create `supabase/migrations/20261218000100_media_team_modules.sql`, `supabase/tests/database/340_media_team_modules.test.sql`. Modify `170`, `330`, `lib/modules.ts`, `scripts/lib/provision.mjs`, `fleet/*.json`.

**Interfaces:** Produces `ModuleKey` `'team_management' | 'media'`, appended in that order after `juniors`.

- [ ] Failing pgTAP: backfill true; each write above refused with its module off and accepted with it on; articles and availability windows not writable; `gallery_photo_visible` false and no public gallery rows with media off; no availability reminder; photo consent withdrawal works with media off.
- [ ] Implement; `npm run db:test && npm run db:lint && npm run db:types`. Commit.

### Task 2: App

**Files:** Create layouts for `app/(public)/news`, `app/gallery`, `app/availability`, `app/selection`. Modify the admin layouts of `news`, `gallery`, `availability`, `matches/[id]/select`; `lib/nav-links.ts`, `lib/auth/sections.ts`, `app/dashboard/_lib/links.ts`, dashboard panels, `components/gallery/MatchPhotosLink.tsx`, `components/share/AnnouncedXi.tsx`, `app/results/[id]/page.tsx`, `lib/onboarding.ts`, `lib/db/setup.ts`.

- [ ] Failing unit tests for menus, admin sections, dashboard links, setup steps, `MatchPhotosLink` and `AnnouncedXi`; implement; typecheck, lint, unit. Commit.

### Task 3: Journeys and docs

- [ ] Extend `tests/e2e/admin/plan-gating.spec.ts` (both off: menu, pages, match scoring still opens); docs; full suites; fresh review; push.
