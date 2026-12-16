# Module registry and menus (checkpoint 1.1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The four switches that exist today (`professional_scoring`, `analytics`, `shop`, `juniors`) decide every menu, page and reminder, for visitors as well as members, and work already under way can still be finished.

**Architecture:** `lib/modules.ts` becomes the one list of modules. A new public RPC, `enabled_modules()`, tells any visitor which are on (today only signed-in users can read that). The root layout reads it once per request and passes it to client components through `SessionProvider`; server layouts gate pages with one `ModuleGate` component.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Supabase (PostgreSQL), Vitest, pgTAP, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Part A, checkpoint 1.1)

## Global Constraints

- Branch `feat/modules`, stacked on PR #44. Do not push to `feat/production-readiness`.
- No new module keys here; 1.2 to 1.4 add them. Database column and error names stay (`club_entitlements.features`, `FEATURE_DISABLED`).
- Off means: no menu link; visitors and members get "not found"; staff see the existing "isn't on your club's plan" message; writes raise `FEATURE_DISABLED`; its reminders stop. Data is never deleted.
- Existing orders can still be paid, fulfilled, cancelled, refunded and have proof uploaded while the shop is off. New orders cannot be placed.
- If the module list cannot be read, treat every module as on in the UI; the database still refuses what is off.
- The module list is never cached across requests: a switch takes effect on the next page load.
- Only `lib/db` builds queries. All error copy lives in `lib/db/errors.ts`. No `select('*')` as anon.
- Migrations are additive: new file `supabase/migrations/20261216000100_modules.sql`; never edit a merged one.

**Moved to 1.4:** refusing a module whose requirement is off (spec rule 2). None of today's four keys depends on another of the four, so there is nothing to enforce or test until `scoring` exists.

## Review Focus

1. The module list fails to load: menus stay complete and pages open, instead of the site looking empty. (Task 2, Task 4)
2. Shop switched off with an order awaiting payment: staff still see Orders, and the buyer's order page still opens. (Task 1, Task 3, Task 4)
3. A visitor follows an old link or bookmark to `/shop` when it is off: "not found", not a blank or broken page. (Task 4)
4. A shop-only staff member whose shop is off: the admin area still opens and is not an error. (Task 3)
5. Juniors switched off with a safeguarding check about to expire: no reminder is sent, and one is sent once it is back on. (Task 1)

---

### Task 1: Database

**Files:**
- Create: `supabase/migrations/20261216000100_modules.sql`
- Create: `supabase/tests/database/320_modules.test.sql`
- Modify: `supabase/tests/database/230_people_commerce_minors.test.sql:150-157` (three assertions state the old rule)
- Modify: `lib/database.types.ts` (generated)

**Interfaces:**
- Produces: `public.enabled_modules() returns text[]`, callable by `anon` and `authenticated`, in `private.known_features()` order.

- [ ] **Step 1: Write the failing pgTAP tests** in `320_modules.test.sql`, with `begin; select plan(n); … rollback;` and personas as in `310`:

| Test name | Setup | Assertion |
|---|---|---|
| `anon_reads_enabled_modules` | features `{"shop":true,"analytics":false,"juniors":true}`, as anon | `enabled_modules()` = `array['shop','juniors']` |
| `no_features_is_empty_not_null` | features `{}` | `enabled_modules()` = `'{}'::text[]` |
| `anon_still_cannot_read_entitlements` | as anon | `select * from public.club_entitlements` throws `42501` |
| `new_order_refused_when_shop_off` | shop off | `create_order` raises `FEATURE_DISABLED` |
| `existing_order_can_be_paid` / `_fulfilled` / `_cancelled` / `_refunded` | order placed with the shop on, then shop off | `lives_ok` for each RPC, on separate orders where the state needs it |
| `proof_upload_allowed_for_existing_order` | same | `request_payment_proof_upload` lives |
| `suspended_club_still_refuses_order_changes` | `billing_status = 'suspended'` | `mark_order_paid` raises `CLUB_SUSPENDED` |
| `no_membership_reminder_when_shop_off` | active membership ending in 5 days, shop off | `private.send_membership_reminders()` = 0, no `membership_expiring` notification |
| `no_safeguarding_reminder_when_juniors_off` | check expiring in 5 days, juniors off | `private.send_safeguarding_reminders()` = 0 |
| `safeguarding_reminder_resumes` | then juniors on | returns 1 |

- [ ] **Step 2:** Run `npm run db:test`. Expected: `320` fails with `function public.enabled_modules() does not exist`.

- [ ] **Step 3: Write the migration.**
  - `enabled_modules()`: `language sql stable security invoker set search_path = ''`; the keys of `private.known_features()` for which `private.feature_enabled(key)`, as an array, never null. Grant execute on it and on `private.known_features()` to `anon, authenticated`.
  - `create or replace` these from their **latest** definitions, changing only what is listed:

| Function | Latest definition in | Change |
|---|---|---|
| `private.lock_order_for` | `20261204000500` | `assert_writable('shop')` → `assert_writable()` |
| `private.request_payment_proof_upload_impl` | `20261205000100` | same |
| `private.attach_payment_proof_impl` | `20261205000100` | same |
| `private.send_membership_reminders` | `20261204000200` | first statement: return 0 unless `feature_enabled('shop')` |
| `private.send_safeguarding_reminders` | `20261205000400` | first statement: return 0 unless `feature_enabled('juniors')` |

- [ ] **Step 4:** In `230`, change the `mark_order_paid`, `cancel_order` and `refund_order` cases from `FEATURE_DISABLED` to the result each now gives for that order's state. Keep the plan count right.
- [ ] **Step 5:** Run `npm run db:test && npm run db:lint && npm run db:types && npm run db:reset`. Expected: `Result: PASS`, no schema errors, `enabled_modules` in the types.
- [ ] **Step 6:** Commit: `feat(modules): public module list; existing orders can be finished with the shop off`

---

### Task 2: Registry and session context

**Files:**
- Create: `lib/modules.ts` (replaces `lib/features.ts`, which is deleted)
- Create: `lib/modules-server.ts`
- Rename: `lib/__tests__/features-parity.test.ts` → `lib/__tests__/modules.test.ts`
- Modify: `lib/db/club.ts`, `components/layout/SessionProvider.tsx`, `app/layout.tsx`
- Modify imports: `app/admin/settings/page.tsx`, `components/FeatureUnavailable.tsx`, `components/__tests__/FeatureUnavailable.test.tsx`, `scripts/__tests__/provision.test.ts`

**Interfaces:**
- Consumes: `enabled_modules` RPC.
- Produces:

```ts
// lib/modules.ts (no server imports: used by client components)
export type ModuleKey = 'professional_scoring' | 'analytics' | 'shop' | 'juniors'
export type EnabledModules = readonly ModuleKey[] | null            // null = could not be read
export const MODULES: readonly { key: ModuleKey; label: string; neutral: string }[]
export function moduleOn(enabled: EnabledModules, key: ModuleKey | undefined): boolean  // undefined key or null list = true
export function moduleLabel(key: ModuleKey): string
export function operatorContactEmail(): string | null               // moved unchanged
export function upgradeMailto(key: ModuleKey, clubName: string, email?: string | null): string | null
// lib/db/club.ts
export async function listEnabledModules(db: Db): Promise<ModuleKey[]>
export type Feature = ModuleKey                                     // existing callers of hasFeature keep working
// lib/modules-server.ts ('server-only')
export const getEnabledModules: () => Promise<EnabledModules>       // React cache(): one read per request; null on error
// components/layout/SessionProvider.tsx
export function useModules(): EnabledModules                        // prop `modules`, default null
```

- [ ] **Step 1: Write the failing tests** in `lib/__tests__/modules.test.ts`:

```ts
expect(MODULES.map(m => m.key)).toEqual(knownFeaturesFromSql)   // keep the existing SQL parsing
expect(moduleOn(['shop'], 'shop')).toBe(true)
expect(moduleOn(['shop'], 'juniors')).toBe(false)
expect(moduleOn([], 'shop')).toBe(false)
expect(moduleOn(null, 'shop')).toBe(true)                       // unreadable: show it, the database decides
expect(moduleOn([], undefined)).toBe(true)                      // a link that belongs to no module
```

- [ ] **Step 2:** Run `npx vitest run lib/__tests__/modules.test.ts`. Expected: FAIL, cannot resolve `../modules`.
- [ ] **Step 3:** Implement the interfaces above. Labels and neutral copy move over from `lib/features.ts` word for word. `app/layout.tsx` adds `getEnabledModules()` to its existing `Promise.all` and passes `modules` to `SessionProvider`.
- [ ] **Step 4:** Add an integration test, `tests/integration/modules.test.ts`: `listEnabledModules(anonDb())` returns the seeded features; after a service-role update turning `shop` off, the next call omits it. Restore in `finally`.
- [ ] **Step 5:** Run `npx tsc --noEmit && npm run lint && npx vitest run && npm run test:integration`. Expected: all pass; `grep -rn "lib/features" app components lib scripts` prints nothing.
- [ ] **Step 6:** Commit: `refactor(modules): one module registry, available to every page`

---

### Task 3: Menus

**Files:**
- Create: `lib/nav-links.ts`, `lib/__tests__/nav-links.test.ts`
- Modify: `components/layout/Nav.tsx:12-21,504,566`, `lib/auth/sections.ts`, `lib/auth/__tests__/sections.test.ts`
- Modify: `app/admin/layout.tsx`, `app/admin/page.tsx`
- Modify: `app/dashboard/_lib/links.ts`, `app/dashboard/_components/RolePanels.tsx`, `app/dashboard/_components/RightColumn.tsx:42-58`
- Modify: `lib/db/commerce.ts`

**Interfaces:**
- Consumes: `moduleOn`, `EnabledModules`, `useModules`, `getEnabledModules`.
- Produces:

```ts
// lib/nav-links.ts
export function publicLinks(enabled: EnabledModules): { href: string; label: string }[]
// lib/auth/sections.ts: AdminSection gains `module?: ModuleKey`
export function navSectionsFor(caps: readonly Capability[], enabled?: EnabledModules, opts?: { openOrders?: boolean }): AdminSection[]
// app/dashboard/_lib/links.ts (each link may carry `module`)
export function getAdminLinks(enabled: EnabledModules): DashboardLink[]
export function getShopLinks(enabled: EnabledModules): DashboardLink[]   // replaces SHOP_LINKS
// lib/db/commerce.ts
export async function hasOpenOrders(db: Db): Promise<boolean>            // any order with status `pending_payment` or `paid`
```

Section modules: `orders`, `products`, `memberships` → `shop`; `safeguarding` → `juniors`. Public links: `/shop` → `shop`. Dashboard links: Analytics → `analytics`, Safeguarding (link and coach tile) → `juniors`, Products → `shop`.

- [ ] **Step 1: Write the failing tests.**

```ts
// nav-links.test.ts
expect(publicLinks([]).map(l => l.href)).not.toContain('/shop')
expect(publicLinks(['shop']).map(l => l.href)).toContain('/shop')
expect(publicLinks(null).map(l => l.label)).toEqual(['Fixtures','Results','Squad','Stats','Records','News','Shop','Contact'])
// sections.test.ts
const nav = (...a: Parameters<typeof navSectionsFor>) => navSectionsFor(...a).map(s => s.key)
expect(nav(['shop'], [])).toEqual([])
expect(nav(['shop'], [], { openOrders: true })).toEqual(['orders'])
expect(nav(['shop'], ['shop'])).toEqual(['orders', 'products', 'memberships'])
expect(nav(['admin'], ['shop'])).not.toContain('safeguarding')
expect(nav(['admin'], null)).toContain('safeguarding')
```

- [ ] **Step 2:** Run `npx vitest run lib/__tests__/nav-links.test.ts lib/auth`. Expected: FAIL.
- [ ] **Step 3:** Implement. The admin layout and hub call `hasOpenOrders` only when the caller can use the shop and `shop` is off. With no sections left, the hub says: "Nothing to manage here at the moment." In `RightColumn`, hide "Renew" and "Join this season" when `shop` is off; the membership itself still shows.
- [ ] **Step 4:** Run `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(modules): menus follow the client's modules`

---

### Task 4: Pages

**Files:**
- Create: `components/ModuleGate.tsx`, `components/__tests__/ModuleGate.test.tsx`
- Create: `app/(public)/shop/ShopView.tsx` (today's client `page.tsx`, without its `shopOff` branch); `app/(public)/shop/page.tsx` becomes a server component
- Create: `app/dashboard/safeguarding/layout.tsx`
- Modify: `app/(public)/shop/_lib/useShop.ts` (drop the entitlement read and `shopOff`), `app/analytics/layout.tsx`
- Modify: `app/admin/products/layout.tsx`, `app/admin/memberships/layout.tsx`, `app/admin/safeguarding/layout.tsx`

**Interfaces:**
- Consumes: `getEnabledModules`, `moduleOn`, `FeatureUnavailable`, `getSession`.
- Produces: `export default async function ModuleGate(props: { module: ModuleKey; children: React.ReactNode })`: on → children; off and the viewer holds any capability → `<FeatureUnavailable variant="page">`; off otherwise → `notFound()`.

Never gated, because existing orders live there: `/shop/order/[id]`, `/membership/order/[id]`, `/order`, `/admin/orders`. Gate the shop in `page.tsx`, not in a layout, for that reason. In admin layouts `guardSection` runs first, so someone without permission still gets "not found".

- [ ] **Step 1: Write the failing tests** in `ModuleGate.test.tsx`, mocking `getEnabledModules`, `getSession` and `notFound`:

| Modules | Capabilities | Expected |
|---|---|---|
| `['shop']` | none | children |
| `[]` | `['coach']` | `feature-off-shop`, no children |
| `[]` | none | `notFound` called |
| `null` | none | children |

- [ ] **Step 2:** Run `npx vitest run components/__tests__/ModuleGate.test.tsx`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the gate and apply it to the pages listed. In the analytics layout it replaces the `status === 'off'` branch; the "No analytics to show yet" branch stays.
- [ ] **Step 4:** Run `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(modules): pages of a switched-off module are closed`

---

### Task 5: Journeys and documentation

**Files:**
- Modify: `tests/e2e/admin/plan-gating.spec.ts`
- Modify: `CLAUDE.md`, `DEPLOYMENT.md:177-190`, the roadmap spec (1.1 status; note that rule 2 moved to 1.4)

- [ ] **Step 1: Extend the e2e spec** (it already switches everything off and restores it). Place one guest order through `create_order` **before** switching off, then:

| Journey | Assertion |
|---|---|
| Visitor (`ANON_STATE`) on `/` | the menu has no "Shop" link |
| Visitor on `/shop` | the response status is 404 |
| Member on `/shop` | 404 (replaces the neutral-copy check; the guardian check on `/dashboard/family` stays) |
| Visitor on `/order?token=…` | the order and its reference show |
| Shop persona on `/admin` | "Orders" in the menu; no "Products" |
| Shop persona on `/admin/orders` | marks that order paid |
| Admin on `/admin/products` | `feature-off-shop` |
| Admin on `/admin/safeguarding` | `feature-off-juniors` |
| Visitor on `/` after switching the shop back on | "Shop" is in the menu on the next load |

- [ ] **Step 2:** Run the whole suite on a production build with the local stack's values exported (`NEXT_PUBLIC_*` is fixed at build time, so a build without them breaks every page): `npm run build && npm run check:bundle && npm run db:reset && E2E_PROD=1 npx playwright test`. Expected: all pass.
- [ ] **Step 3: Update the docs.** `CLAUDE.md`: `lib/modules.ts`, `enabled_modules`, `ModuleGate`, how to add a module, and the build-time env note above. `DEPLOYMENT.md`: what switching a module off does. Roadmap: 1.1 → Done.
- [ ] **Step 4:** Commit: `test(modules): switched-off module journeys; docs`
