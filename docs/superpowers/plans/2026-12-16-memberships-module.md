# Memberships Apart From Shop (checkpoint 1.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client can have memberships without a kit shop, a kit shop without memberships, both, or neither.

**Architecture:** A fifth module key, `memberships`. A product's category decides its module (`membership` -> `memberships`, `kit` -> `shop`), and the database checks each order line and each product write against it. Pages shared by both (`/shop`, `/admin/products`, `/admin/orders`) open when either is on and show only the parts that are on.

**Tech Stack:** Supabase (PostgreSQL, pgTAP), Next.js 16, React 19, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Part A, checkpoint 1.2)

## Global Constraints

- Existing clients notice no change: the migration sets `memberships` to the client's current `shop` value (not a flat `true`, which would switch memberships on for a client without a shop).
- Off means: no menu link, "not found" for the public, staff told it is a plan matter, writes raise `FEATURE_DISABLED`, its reminders stop.
- Orders already placed can always be paid, fulfilled, cancelled or refunded, and an existing membership runs to its end date.
- "Membership required for selection" does nothing while `memberships` is off.
- Data is kept; export and erasure ignore switches.
- Only `lib/db` builds queries; error copy lives in `lib/db/errors.ts`.

## Review Focus

- An order mixing kit and a membership while only one is on: refused whole, nothing stored.
- A saved cart or open shop tab from before a switch: a clear message, no half-made order.
- Shop off, memberships on: no empty "Playing Kit" section, no cart, and the menu says "Membership".
- Memberships off with "membership required for selection" still ticked: the coach can save a team and sees no membership warnings.
- A renewal link in an old email after memberships went off: "not found", not a broken page.

---

### Task 1: Database

**Files:** Create `supabase/migrations/20261217000100_memberships_module.sql`, `supabase/tests/database/330_memberships_module.test.sql`. Modify `000_setup`, `170`, `320` where they list modules; `lib/modules.ts`, `scripts/lib/provision.mjs` (`KNOWN_FEATURES`), `fleet/*.json`, `lib/database.types.ts`.

**Interfaces:**
- Produces: `private.known_features()` = `professional_scoring, analytics, shop, memberships, juniors`; `private.product_module(category text) returns text`; `ModuleKey` gains `'memberships'`.

- [ ] **Step 1: Failing pgTAP tests** in `330`: backfill copies `shop`; kit order with `shop` off and `memberships` on -> `FEATURE_DISABLED`; membership order with `memberships` off and `shop` on -> `FEATURE_DISABLED`; mixed order with one off -> `FEATURE_DISABLED` and no order row; each alone succeeds when its module is on; product insert/update/delete follows the category's module, including changing a product's category into a module that is off; anon sees only active products whose module is on; `send_membership_reminders()` returns 0 with `memberships` off and shop on; `save_selection` with `require_membership_for_selection` on and `memberships` off succeeds; an existing membership order can be marked paid with `memberships` off and activates the membership.
- [ ] **Step 2:** Run `npm run db:test`. Expected: `330` fails (unknown feature `memberships`).
- [ ] **Step 3: Implement.** Replace, from their latest definitions, `known_features`, `create_order_impl` (refuse early when both are off, then `assert_writable(private.product_module(prod.category))` per line), `send_membership_reminders`, the `save_selection` membership rule, and the four product policies plus `products_select_active`.
- [ ] **Step 4:** `npm run db:test && npm run db:lint && npm run db:types && npm run db:reset`. Expected: all pass, types unchanged except where functions changed.
- [ ] **Step 5:** Commit `feat(modules): memberships are a module of their own (database)`.

### Task 2: Menus, pages and settings

**Files:** Modify `lib/modules.ts`, `lib/nav-links.ts`, `lib/auth/sections.ts`, `lib/auth/nav-sections.ts`, `components/ModuleGate.tsx`, `app/(public)/shop/*`, `app/admin/products/*`, `app/admin/memberships/layout.tsx`, `app/dashboard/_lib/links.ts`, `app/dashboard/_components/RightColumn.tsx`, `components/shop/ShopLink.tsx`, `lib/db/setup.ts`, the settings membership checkbox, and the two selection pages that read `require_membership_for_selection`. Tests beside each.

**Interfaces:**
- Produces: `moduleOn(enabled, key?: ModuleKey | readonly ModuleKey[])` (a list = any of them); `ModuleGate` takes the same type and names the first key in its message.

- [ ] **Step 1: Failing unit tests.** `moduleOn` with a list; public menu is "Shop" with shop on, "Membership" (same `/shop` address) with only memberships on, neither with both off; admin Memberships follows `memberships`, Products and Orders follow either; dashboard Renew/Join follow `memberships`; bank details setup step shows when either is on; shop page shows only the sections that are on.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** The product form offers only categories whose module is on. The settings checkbox for membership-required selection is disabled with the plan note while `memberships` is off.
- [ ] **Step 4:** `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: clean.
- [ ] **Step 5:** Commit `feat(modules): shop and memberships appear separately`.

### Task 3: Journeys and docs

**Files:** Create `tests/e2e/admin/memberships-module.spec.ts`. Modify `tests/e2e/admin/plan-gating.spec.ts`, `tests/integration/modules.test.ts`, `CLAUDE.md`, `DEPLOYMENT.md`, the roadmap.

- [ ] **Step 1:** Journeys: memberships only (menu, page without kit, a player joins); shop only (kit on sale, no membership section, no Renew/Join on the dashboard). Restore entitlements afterwards.
- [ ] **Step 2:** Full e2e on a production build, integration, and pgTAP. Expected: all pass.
- [ ] **Step 3:** Update the docs, mark 1.2 done, commit `docs(modules): memberships module`.
