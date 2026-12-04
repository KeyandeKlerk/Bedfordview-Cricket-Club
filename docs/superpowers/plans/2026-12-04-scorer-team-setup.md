# Scorer Team Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the scorer's three setup screens (our XI, opposition XI, captain & keeper) with one team-setup screen: a tab per side, captain and keeper at the top of each tab, one Continue to the toss.

**Architecture:** `SetupBccXi` and `SetupOppXi` lose their own Confirm buttons and report their current XI upward (`onChange`). A new `TeamSetup` keeps both mounted (the inactive one `hidden`), owns captain/keeper per side keyed by a stable player key, and emits both XIs with flags on Continue. `lib/cricket/phases.ts` gets one `setup_teams` phase in place of three. Nothing sent to the server changes.

**Tech Stack:** Next.js 16 / React 19 client components, vitest + Testing Library (dom project), Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-04-scorer-team-setup-design.md`, superseded where they differ by `docs/superpowers/specs/2026-12-04-scoring-flow-redesign-design.md` (pick lists alphabetical by first name)

## Global Constraints

- Methodology: ease of use and clarity while keeping full functionality: nothing setup does today is dropped.
- Server payloads unchanged: `start_match` / `amend_match_setup` receive the same XIs, flags, short sides and toss.
- Captain and keeper required for both sides (as today).
- Every name list on the screen (our list, the opposition list, captain/keeper options) is alphabetical by first name, then surname (case-insensitive, `localeCompare`). Batting order is still tick order (coach's order first) — display order never changes it.
- Fits 320 px wide: no sideways scroll, every button ≥ 44×44 (`scorer-screens-fit.spec.ts`).
- Read-only (lock elsewhere / suspended) shows the existing read-only setup notice.
- Copy: tab = `<side name> <n>/<xi>` (+ ` ✓` when complete); button `Continue to toss →`; missing line per side `<side name>: <parts joined by ", ">`, parts `N more player(s)` / `pick a captain` / `pick a keeper`, sides joined by ` · `.

## Review Focus

1. Switching tabs must never lose a tick, a typed name, short side or captain/keeper — Task 3 test.
2. A captain/keeper who is unticked (or a typed captain whose name is edited) must be cleared, never sent stale — Task 3 tests.
3. Amending after start re-opens with both XIs and captain/keeper restored, and Continue goes to openers (toss is fixed) — Task 4 test.
4. Two sides whose names are identical in the list vs typed (same person ticked and typed) still count once — covered by existing SetupOppXi tests, kept.
5. Phone 320×568: tabs, selects and the Continue bar fit, Continue reachable without sideways scroll — Task 5 (screens-fit).

---

### Task 1: One `setup_teams` phase

**Files:**
- Modify: `lib/cricket/phases.ts`
- Test: `lib/cricket/__tests__/phases.test.ts`

**Interfaces:**
- Produces: `Phase` = `'setup_teams' | 'toss' | 'select_openers' | 'scoring' | 'innings_break' | 'match_complete'`.

- [ ] **Step 1:** Update tests 1.1–1.4 and the away-side case (line ~156) to expect `'setup_teams'` where they expected `setup_bcc_xi` / `setup_opp_xi` / `captain_keeper`.
- [ ] **Step 2:** `npx vitest run lib/cricket/__tests__/phases.test.ts` → FAIL (old phase names).
- [ ] **Step 3:** In `detectPhase`, return `'setup_teams'` for any of: our side < 11, their side < 11, missing captain/keeper. Add `'setup_teams'` to the union and keep the three old names until Task 4 removes them, so every commit typechecks. Until Task 4 the shell maps `setup_teams` to its first old step (one line in its `detectPhase` wrapper).
- [ ] **Step 4:** Test passes.
- [ ] **Step 5:** Commit `refactor(scorer): one setup_teams phase`.

### Task 2: XI lists report upward instead of confirming

**Files:**
- Modify: `components/scorer/SetupBccXi.tsx`, `components/scorer/SetupOppXi.tsx`
- Test: `components/scorer/__tests__/SetupOppXi.test.tsx`, new `components/scorer/__tests__/SetupBccXi.test.tsx`
- Create: `components/scorer/pickKey.ts`

**Interfaces:**
- Produces, both components: prop `onChange: (state: { drafts: MatchPlayer[]; shortSide: boolean }) => void` called after every change and once on mount (from a `useEffect` on the computed drafts). `onComplete` and the Confirm button are removed; heading, page padding and wrapper width are removed (the parent lays out). The count, short-side toggle, search, list, typed rows and duplicate note stay. Drafts are built exactly as `handleConfirm` builds them today (batting order rules unchanged; `SetupBccXi` keeps "current XI / coach's order first, then added in pick order").
- Both components take `marks?: Record<string, string>` keyed by `pickKey` (Task 3; define `pickKey` in `components/scorer/pickKey.ts` here so both tasks share it) and render the mark after a ticked player's name (`(C)`, `(†)` or `(C) (†)`).
- Both lists render alphabetically by first name, then surname (`SetupOppXi` no longer relies on the list's last-played order).
- `SetupOppXi` length > 50 check moves to the parent's validity: export `oppDraftsValid(drafts: MatchPlayer[]): boolean` (each first/last ≤ 50).

- [ ] **Step 1:** Rewrite SetupOppXi tests to read `const last = (fn) => fn.mock.calls.at(-1)[0]` instead of clicking Confirm; every existing case keeps its assertion on the drafts. New SetupBccXi tests: `'reports the coach's selection on mount in the coach's order'`, `'a player ticked later bats after the coach's picks'`, `'short side is reported'`, `'the list is alphabetical by first name but batting order is tick order'` (both files: rows render `Ann…, Bob…, Cal…` for an unsorted input; ticking Cal then Ann gives drafts Cal 1, Ann 2), and in both files `'a ticked player shows their mark'` (marks `{ [key]: '(C)' }` → text `Pat Player (C)` / `Ann Lee (C)`).
- [ ] **Step 2:** Run both files → FAIL (no `onChange`).
- [ ] **Step 3:** Implement. Use `useEffect(() => onChange({ drafts, shortSide }), [drafts, shortSide])` with `drafts` memoised (callback held in a ref so a new parent function does not loop).
- [ ] **Step 4:** Both files pass.
- [ ] **Step 5:** Commit with Task 4 if the shell does not yet compile (ledger it), else `refactor(scorer): XI lists report their XI upward`.

### Task 3: `TeamSetup` — tabs, captain/keeper, Continue

**Files:**
- Create: `components/scorer/TeamSetup.tsx`
- Test: `components/scorer/__tests__/TeamSetup.test.tsx`

**Interfaces:**
- Consumes: Task 2 components, `pickKey(p: MatchPlayer): string` (`player_id ?? opposition_player_id ?? 'n:' + lower(trim(opposition_name))`), `OppositionPick`, `OppositionPlayerOption`.
- Produces:
```ts
interface TeamSetupProps {
  matchId: string; ourSide: 'home' | 'away'; ourName: string; oppName: string; xiSize: number
  availablePlayers: AvailablePlayer[]; initialOurIds: string[]
  oppositionList: OppositionPlayerOption[]; initialOppPicks: OppositionPick[]
  initialShortSides: { home: boolean; away: boolean }
  initialFlags: { captain: Partial<Record<'home' | 'away', string>>; keeper: Partial<Record<'home' | 'away', string>> } // pickKeys
  playerName: (draft: MatchPlayer) => string
  onComplete: (players: MatchPlayer[], shortSides: { home: boolean; away: boolean }) => void
}
```
- Layout: `role="tablist"` of two `role="tab"` buttons (our side first; `aria-selected`; each ≥ 44 px high, half width); under it, for the active side, two labelled selects (`aria-label` `<side name> captain` / `<side name> keeper`, options = that side's drafts by `playerName`, first option `Select…`); then both list components, the inactive one wrapped in `hidden`. Sticky bottom bar: missing line + `Continue to toss →`. Passes `marks` to each list from its captain/keeper keys.
- Opening tab: ours, unless our initial XI is already complete (count rule) — then the opposition.
- Captain/keeper state per side is a `pickKey`; on every `onChange` from a list, a key no longer among that side's drafts is cleared.

- [ ] **Step 1: Write the failing tests** (names and assertions):
  - `'a tab per side with counts, ours first'` — tabs `/^LDCC 0\/2/`, `/^Reiger Park 0\/2/`; first `aria-selected="true"`.
  - `'opens on the opposition tab when our XI is already full'` — `initialOurIds` of 2 with xiSize 2 → Reiger Park tab selected.
  - `'switching tabs keeps ticks, typed names and short side'` — tick two on ours, switch, type a name, switch back: both still checked; switch again: typed value present.
  - `'captain and keeper list only that side's ticked players, alphabetically'` — ticking Pat Player then Alex Adams gives options of `LDCC captain` = `['Select…', 'Alex Adams', 'Pat Player']`.
  - `'unticking the captain clears the captain'` and `'editing a typed captain's name clears the captain'`.
  - `'Continue is disabled and says what is missing per side'` — text `LDCC: pick a captain, pick a keeper · Reiger Park: 2 more players, pick a captain, pick a keeper`.
  - `'Continue sends both XIs with flags and short sides'` — `onComplete` players: ours with exactly one `is_captain` / `is_keeper` on the chosen ids, theirs likewise; `shortSides` as toggled.
  - `'re-entering restores captain and keeper'` — `initialFlags` keys → selects show those players; Continue enabled.
  - `'a tab shows ✓ when its side is complete'`.
  - `'the chosen captain and keeper are marked in the list'` — `Pat Player (C)`, `Alex Adams (†)`.
- [ ] **Step 2:** `npx vitest run components/scorer/__tests__/TeamSetup.test.tsx` → FAIL (module missing).
- [ ] **Step 3:** Implement `TeamSetup` per the interface.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(scorer): one team setup screen with a tab per side`.

### Task 4: Wire into ScorerShell; remove CaptainKeeperSetup

**Files:**
- Modify: `components/scorer/ScorerShell.tsx` (SETUP_PHASES, `SetupPhaseHeader` "STEP n / 3", the three setup phases → one `setup_teams` block, toss Back → `setup_teams`, openers "← Amend XI" → `setup_teams`), `lib/cricket/phases.ts` (drop the old names if kept in Task 1)
- Delete: `components/scorer/CaptainKeeperSetup.tsx`
- Test: `components/scorer/__tests__/ScorerShell.io.test.tsx` (walkSetup), plus any `ScorerShell.*.test.tsx` that walks setup

**Interfaces:**
- Consumes: `TeamSetup`, `pickKey` (`components/scorer/pickKey.ts`).
- The shell builds `initialFlags` from current `matchPlayers` (`pickKey` of the side's `is_captain` / `is_keeper` row) and `initialOppPicks` exactly as the current `setup_opp_xi` block does. `onComplete` replaces both sides' players, sets `shortSides`, `setSetupDirty(true)`, then `setPhase(matchStarted ? 'select_openers' : 'toss')`.
- Steps: Teams 1/3, Toss 2/3, Select Openers 3/3. Read-only uses `readOnlySetup(1, 'Teams')`.

- [ ] **Step 1:** Update `walkSetup` to the new screen: our tab (short side, tick 8), captain/keeper via the `TCC captain` / `TCC keeper` selects, opposition tab (list ticks + typed), its selects, `Continue to toss →`. Add `'amending after the start re-opens the team screen with captain and keeper, and Continue goes to openers'` (started match props; click `← Amend XI`; selects show the saved captain/keeper; Continue → `Start Scoring` / openers screen visible; `amendMatchSetup` called with the same flags on confirm).
- [ ] **Step 2:** Run `npx vitest run components/scorer` → FAIL.
- [ ] **Step 3:** Implement the wiring; delete `CaptainKeeperSetup.tsx`.
- [ ] **Step 4:** `npx vitest run` and `npx tsc --noEmit` and `npm run lint` all green.
- [ ] **Step 5:** Commit `feat(scorer): team setup replaces the three setup steps`.

### Task 5: E2E and docs

**Files:**
- Modify: `tests/e2e/helpers/scorer-ui.ts` (`setUpTwoASide`, `pickOpposition` doc), `tests/e2e/scorer/opposition-list.spec.ts`, `tests/e2e/admin/suspended-club.spec.ts` (read-only check: `Continue to toss` count 0), `tests/e2e/scorer/scorer-screens-fit.spec.ts` (atStep names: `'teams (ours)'`, `'teams (opposition)'`, `'toss'`, `'openers'`), `tests/e2e/admin/free-hit-condition.spec.ts` if it keys on step names, `CLAUDE.md` (Scorer Shell phase list and opposition XI paragraph).

- [ ] **Step 1:** `setUpTwoASide`: on the our tab tick `home`, pick captain = home[0], keeper = home[1] (selects by label); `atStep('teams (ours)')`; click the opposition tab; `pickOpposition`; captain = away[0], keeper = away[1]; `atStep('teams (opposition)')`; `Continue to toss →`; toss and openers as today. opposition-list spec: replace the `Confirm Squad` steps with ticking ours then opening the opposition tab.
- [ ] **Step 2:** `npm run db:reset && npx playwright test tests/e2e/scorer tests/e2e/admin` → PASS (2 prod-only skipped). Then the prod run of `opposition-list` / `offline-reopen` (`npm run build` with env from `supabase status`, `E2E_PROD=1`) → PASS.
- [ ] **Step 3:** Full gates: `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, full `npx playwright test` after `db:reset`.
- [ ] **Step 4:** Update CLAUDE.md: phase machine `setup_teams → toss → select_openers → …`; team setup paragraph (tabs, captain/keeper on the tab, Continue rules).
- [ ] **Step 5:** Commit `test(e2e): team setup journeys; docs`.
