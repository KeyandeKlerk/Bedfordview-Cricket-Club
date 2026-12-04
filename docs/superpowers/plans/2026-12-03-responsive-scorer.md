# Responsive Scorer (part 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The scoring screen fits with no scrolling from 320×568 phones to 1024×768 tablets. It uses layout "A", a two-column sideways layout, a scorecard panel inside the scorer, and a simpler wicket pop-up. Nothing about how balls are recorded changes.

**Architecture:** The scoring-phase markup in `components/scorer/ScorerShell.tsx` (currently ~lines 1802–2065) is split into presentational pieces: `ScorerTopBar`, `MatchPanel`, `ScoringPad` and `ScorecardPanel`. All state, handlers and RPC calls stay in `ScorerShell`, and the pieces take props and callbacks. One CSS-grid layout (a scoped `<style>` in a new `ScoringLayout`) places the pieces upright or in two columns by orientation.

**Tech Stack:** Next.js 16 / React 19, scoped `<style>` + CSS variables (no framework), vitest + Testing Library (dom project), Playwright e2e on :3100.

**Spec:** `docs/superpowers/specs/2026-12-03-responsive-scorer-design.md`

**Base branch:** `fix/trial-walkthrough` (PR #17). New branch `feat/responsive-scorer`.

## Global Constraints

- No change to `record_ball`, undo/correct, the lock, the offline queue or the validators. Recording handlers are passed through unchanged.
- Tap targets ≥ 44×44 px. `RunButtons` keeps `DEBOUNCE_MS = 400`.
- Dialogs use `DialogFrame` / `useDialogA11y`; never `window.confirm`.
- Stable selectors: button names `'0'`–`'6'`, `'Wide'`, `'No Ball'`, `'Bye'`, `'Leg Bye'`, `'⚙ Match options'`, and testids `score-header`, `lock-banner`, `sync-chip`, `offline-note`. Any rename is updated in the same commit.
- Undo gains a confirm step (an intended change). Tests that undo gain one confirm click and nothing else.
- Must work from the offline shell: no new runtime fetch is required to render the scoring screen.
- No horizontal or vertical page scroll on the scoring screen at 320×568, 390×844, 844×390, 768×1024 or 1024×768. The phone-sideways left column may scroll internally; the pad column never scrolls.
- Two-column when `width ≥ 640px` and `width ≥ 1.2 × height`. Use `100dvh`.
- Colours, fonts and the dark theme stay. Keep the `--sf-*` scale variables.

## Review Focus

1. **Banners growing mid-over** (FREE HIT, OFFLINE, lock banner, sync chip, an error). The pad must not move or be pushed off-screen. Add a Task 4 e2e case: with the free-hit banner and the offline banner both showing at 320×568, the run buttons are still in the viewport.
2. **A long player name** (e.g. "Christopher Vanderbijlpark-Montgomery") at 320 wide must truncate with an ellipsis, not widen the page. Add a Task 3 dom test asserting the name cell has `text-overflow: ellipsis`, and include a long name in the Task 4 layout spec fixture.
3. **Rotating the device mid-over** while a pop-up is open. The pop-up stays open and its state is kept; the layout switch is CSS-only, so nothing unmounts. Add a Task 4 e2e case: open the Wide pop-up, change the viewport 390×844 → 844×390, and the dialog is still visible.
4. **Undo on a ball still in the offline queue / Undo while submitting.** The confirm state must not survive a new ball: if a ball is recorded while "Undo the 4?" is showing, the confirm resets. Add a Task 2 dom test.
5. **Free-hit or wide wicket with only Run out allowed.** The More… list must not hide the only valid choice; when the allowed set excludes all four top types, they are shown disabled and the allowed ones are shown without More…. Add a Task 6 dom test.

---

### Task 1: ScorerTopBar with the chase line

**Files:**
- Create: `components/scorer/ScorerTopBar.tsx`
- Create: `lib/cricket/chase.ts`
- Test: `lib/cricket/__tests__/chase.test.ts`, `components/scorer/__tests__/ScorerTopBar.test.tsx`
- Modify: `components/scorer/ScorerShell.tsx` (replace the `score-header` block, ~1824–1860)

**Interfaces:**
- Produces: `chaseLine(args: { target: number | null; runs: number; legalBalls: number; oversPerInnings: number | null }): string | null`. It returns `"Need 42 off 44 · target 129"`, or `"Need 1 off 3 · target 129"`. It returns `null` when `target` is null. When the remaining runs are ≤ 0 it returns `"Target reached"`. When `oversPerInnings` is null (unlimited) it returns `"Need 42 · target 129"`.
- Produces: `ScorerTopBar` props `{ runs: number; wickets: number; oversDisplay: string; runRate: string; chase: string | null; backHref: string; onScorecard: () => void; onOptions: () => void; optionsDisabled?: boolean }`. It renders `data-testid="score-header"`, a "Scorecard" button (accessible name `Scorecard`) and an icon button ⚙ with aria-label `Options`. The name differs from the bottom row's `⚙ Match options` (Task 3) so both selectors stay unique.

- [ ] **Step 1: Write failing tests**
  - `chase.test.ts`: `chaseLine({target:129,runs:87,legalBalls:76,oversPerInnings:20})` → `'Need 42 off 44 · target 129'`; target null → `null`; runs 129 → `'Target reached'`; oversPerInnings null → `'Need 42 · target 129'`.
  - `ScorerTopBar.test.tsx`: renders `87/3`, `12.4`; shows the chase text when given; clicking `Scorecard` calls `onScorecard`; clicking `Options` calls `onOptions`.
- [ ] **Step 2: Run** `npx vitest run lib/cricket/__tests__/chase.test.ts components/scorer/__tests__/ScorerTopBar.test.tsx` → FAIL (modules missing).
- [ ] **Step 3: Implement** both. Replace the header markup in ScorerShell with `<ScorerTopBar>`. Use the innings target in innings 2 (`innings.target`), `oversPerInnings`, and the existing run-rate expression. `onOptions` opens `setMatchOptionsSheet('menu')`. `onScorecard` sets new state `showScorecard` (used in Task 5; until then it toggles nothing visible).
- [ ] **Step 4: Run** the two files plus `npx vitest run components/scorer` → PASS.
- [ ] **Step 5: Commit** `feat(scorer): top bar with chase line, scorecard and options buttons`.

### Task 2: Compact Undo beside the over dots, with confirm

**Files:**
- Modify: `components/scorer/UndoButton.tsx`
- Modify: `components/scorer/ScorerShell.tsx` (move `undoControl` out of `.scorer-secondary` and into the over-dots row)
- Test: `components/scorer/__tests__/UndoButton.test.tsx` (new); update `ScorerShell.io.test.tsx` where it expects "Undo last ball"

**Interfaces:**
- Produces: `UndoButton` gains `variant?: 'compact' | 'full'` (default `'full'`, which keeps today's look for the new-batter picker). Compact: a small `↶ Undo` pill (≥ 44 px hit area), accessible name `Undo last ball`. The first tap shows inline `Undo the 4?` with `Yes, undo` / `Keep` buttons. `onUndo` fires only on `Yes, undo`. `describeBall` from `OverDots.tsx` produces the "the 4" / "the wide" text.
- Confirm resets when `lastBall?.id` changes.

- [ ] **Step 1: Write failing tests** (`UndoButton.test.tsx`):
  - compact: clicking `Undo last ball` does not call `onUndo` and shows `/Undo the 4\?/`; clicking `Yes, undo` calls `onUndo('b1')`; `Keep` hides the confirm.
  - Rerendering with a different `lastBall` while confirming hides the confirm (Review Focus 4).
  - `disabled` with `disabledReason` shows the reason as the title and does not open the confirm.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** In ScorerShell, render `<UndoButton variant="compact" …/>` at the right end of the over-dots row. The new-batter picker keeps the `full` variant. Remove Undo from `.scorer-secondary`.
- [ ] **Step 4: Run** `npx vitest run components/scorer` → PASS. Grep `tests/e2e` for `Undo` and add the confirm click wherever a spec undoes (none known today; verify).
- [ ] **Step 5: Commit** `feat(scorer): compact undo beside this over, confirms first`.

### Task 3: Pad restructure: 0 1 2 3 / 4 6 WICKET, bottom row 5+ · Penalty · Match options

**Files:**
- Create: `components/scorer/ScoringPad.tsx`, `components/scorer/RunsPickerSheet.tsx`
- Modify: `components/scorer/RunButtons.tsx` (drop 5 from the grid; add a `wicket` slot), `components/scorer/ExtrasRow.tsx` (Penalty moves out), `components/scorer/ScorerShell.tsx`
- Test: `components/scorer/__tests__/ScoringPad.test.tsx`, `RunsPickerSheet.test.tsx`; update `RunButtons.test.tsx`

**Interfaces:**
- Produces: `RunsPickerSheet` props `{ onPick: (runs: 5 | 6 | 7) => void; onClose: () => void }`. A `DialogFrame` titled "More runs" with buttons `5`, `6 (all run)` and `7`. It picks with `is_boundary_four: false, is_boundary_six: false`. `runs_off_bat` is capped at 7 by the DB check.
- Produces: `ScoringPad` props `{ onRun: RunButtons['onRun']; onWicket: () => void; onExtra: ExtrasRow['onExtra']; onPenalty: () => void; onOptions: () => void; disabled: boolean; wicketDisabled: boolean; prompt?: React.ReactNode }`. When `prompt` is set (Select new batter / Change bowler / End innings), it replaces the run grid and the extras, as today. The bottom row is always shown.
- Pad grid: 4 columns. Row 1 is `0 1 2 3`. Row 2 is `4` (blue), `6` (gold) and `WICKET` spanning 2. The Wicket button keeps class `scorer-wicket-btn` and its accessible name.
- Bottom row: `5+` (opens RunsPickerSheet), `Penalty` (opens the existing PenaltyModal), `⚙ Match options` (exact text kept).
- Name cells in the batter/bowler rows use `overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0`.

- [ ] **Step 1: Write failing tests**
  - `ScoringPad.test.tsx`: there are buttons named `0,1,2,3,4,6`; there is no button named `5` in the grid. `Wicket` calls `onWicket`. `5+` opens a dialog "More runs" and picking `7` calls `onRun(7,false,false)`. `Penalty` calls `onPenalty`. `⚙ Match options` calls `onOptions`. With `prompt`, the run buttons are absent and the bottom row is present.
  - `RunsPickerSheet.test.tsx`: Escape calls `onClose`; `6 (all run)` calls `onPick(6)`.
  - Review Focus 2: the batter name cell has computed `text-overflow: ellipsis` (assert the style attribute or class).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** `ScorerShell` renders `<ScoringPad>` in place of `.scorer-secondary` + `.scorer-primary` + `.scorer-actions-bar`. The handlers are the existing `submitBall(...)`, `setShowWicketModal(true)`, the ExtrasRow `onExtra` handler, the penalty opener and `setMatchOptionsSheet('menu')`. The contextual prompt markup is passed in as `prompt`.
- [ ] **Step 4: Run** `npx vitest run components/scorer`. Then run `npm run db:reset && npx playwright test tests/e2e/scorer tests/e2e/admin` → PASS. Any spec that tapped `5` now taps `5+` then `5`.
- [ ] **Step 5: Commit** `feat(scorer): pad layout A with 5+ picker and bottom row`.

### Task 4: Responsive layout shell (upright / two-column)

**Files:**
- Create: `components/scorer/ScoringLayout.tsx`, `components/scorer/MatchPanel.tsx`
- Modify: `components/scorer/ScorerShell.tsx` (replace the `--sf-*` scoped style block's layout rules; keep the variables)
- Test: `tests/e2e/scorer/scorer-layout.spec.ts`, `components/scorer/__tests__/MatchPanel.test.tsx`

**Interfaces:**
- Produces: `ScoringLayout` props `{ banners: ReactNode; top: ReactNode; match: ReactNode; pad: ReactNode; scorecardTab?: ReactNode }`.
  - Upright: one column, `height: 100dvh`, grid rows `auto auto 1fr auto` (banners, top, match, pad). The pad row is pinned to the bottom, and the match row absorbs slack.
  - Two-column (`@media (min-width: 640px) and (min-aspect-ratio: 6/5)`): left column = banners, top and match (`overflow-y: auto`); right column = pad (fills height, no overflow).
  - Banners never sit above the pad column in two-column.
- Produces: `MatchPanel` props `{ state: InningsState; playerName; completedOvers: BallEvent[][]; onBallTap; undo: ReactNode; detail: 'compact' | 'full' }`.
  - `compact`: batters, the bowler's figures, this over and Undo.
  - `full` adds the partnership, last wicket (from `state.fallOfWickets.at(-1)`), the previous 2 overs and the bowlers so far (from `state.bowlerStats`).
  - `detail` is chosen by CSS: render both blocks and hide the `full`-only ones with `@media (max-height: 500px), (max-width: 899px)`, so rotation needs no re-render (Review Focus 3).
- Testids: `scoring-pad` on the pad container, `match-panel` on the match panel.

- [ ] **Step 1: Write the failing e2e** `scorer-layout.spec.ts`. Set up a two-a-side match to scoring with `setUpTwoASide`, with one long player name (Review Focus 2). For each of the 5 sizes:
  - `page.setViewportSize`;
  - assert each of the buttons `0 1 2 3 4 6`, `Wicket`, `Wide`, `No Ball`, `Bye`, `Leg Bye`, `5+`, `⚙ Match options` has a bounding box fully inside the viewport;
  - assert `document.scrollingElement.scrollHeight <= innerHeight + 1` and `scrollWidth <= innerWidth`.
  - Extra cases:
    - (Review Focus 1) at 320×568, record a no-ball (FREE HIT banner shows) and `context.setOffline(true)` (OFFLINE banner); the run buttons are still inside.
    - (Review Focus 3) open `Wide`, resize 390×844 → 844×390; the dialog is still visible; close it.
- [ ] **Step 2: Run** `npx playwright test tests/e2e/scorer/scorer-layout.spec.ts` → FAIL at 320×568 and 844×390.
- [ ] **Step 3: Write the failing dom test** `MatchPanel.test.tsx`: renders striker marked `*`, bowler figures `2.4-0-19-1` and the last wicket text when `fallOfWickets` has one; tapping a dot calls `onBallTap`.
- [ ] **Step 4: Implement** `ScoringLayout` and `MatchPanel`, and wire them in ScorerShell. Run sizes: run keys use `min-height: 44px` and `flex: 1` inside the pad so they shrink before anything scrolls.
- [ ] **Step 5: Run** the e2e spec, `npx vitest run components/scorer` and the full scorer e2e folder → PASS.
- [ ] **Step 6: Commit** `feat(scorer): responsive layout, two columns when sideways`.

### Task 5: ScorecardPanel

**Files:**
- Create: `components/scorer/ScorecardPanel.tsx`, `lib/cricket/localScorecard.ts`
- Modify: `components/scorer/ScoringLayout.tsx` (Match | Scorecard tabs in two-column), `components/scorer/ScorerShell.tsx`
- Test: `lib/cricket/__tests__/localScorecard.test.ts`, `components/scorer/__tests__/ScorecardPanel.test.tsx`; extend `scorer-layout.spec.ts`

**Interfaces:**
- Produces: `localScorecard(state: InningsState, playerName: (id: string) => string, dismissalText: (b: BallEvent) => string, balls: BallEvent[]): LocalInningsCard`, where `LocalInningsCard = { batting: { name: string; howOut: string; runs: number; balls: number; fours: number; sixes: number }[]; bowling: { name: string; overs: string; maidens: number; runs: number; wickets: number }[]; extras: InningsState['extras']; total: string; fow: string[]; partnerships: string[] }`. Use `computePartnerships` from `lib/cricket/partnerships.ts`.
- Produces: `ScorecardPanel` props `{ matchId: string; current: LocalInningsCard; currentLabel: string; online: boolean; variant: 'dialog' | 'tab'; onClose?: () => void }`.
  - It fetches `getScorecard(db, matchId)` once when opened and online, and caches it in component state for the session.
  - Earlier innings come from the server data. The current innings always comes from `current` (local, so it is up to date ball-by-ball).
  - Offline with no cached server data, it shows the line `Full scorecard needs a connection` under the current innings.
  - `variant='dialog'` is a full-height `DialogFrame` titled "Scorecard", closed with ✕ or Escape. `variant='tab'` renders inline.
- Two-column: `ScoringLayout` shows tabs `Match` / `Scorecard` (role `tablist`) above the left column. The top-bar `Scorecard` button selects the tab in two-column and opens the dialog upright. Which one is decided by `window.matchMedia` of the same two-column query, checked at click time.
- Opening never touches the lock: no lock or RPC calls except the read.

- [ ] **Step 1: Write failing tests**
  - `localScorecard.test.ts`: two batters, one out caught → `howOut` `'c Smith b Jones'`. Totals, FoW `'1-12 (Naidoo, 3.2)'` and bowler overs `'2.4'` are correct.
  - `ScorecardPanel.test.tsx`:
    - online: calls `getScorecard` once and renders innings 1 from it plus the current innings;
    - offline: does not call it and shows `Full scorecard needs a connection`;
    - Escape closes the dialog variant.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**, reusing `describeBall` / commentary helpers for the how-out text if they already produce it.
- [ ] **Step 4: Extend e2e:**
  - at 390×844, click `Scorecard` → dialog visible with the batting table → ✕ closes it → the pad is still usable (record a `1`, the score increments);
  - at 1024×768, click the `Scorecard` tab → the table shows and the `1` button is still in the viewport and works.
- [ ] **Step 5: Run** the unit and e2e tests → PASS.
- [ ] **Step 6: Commit** `feat(scorer): scorecard panel (dialog upright, tab sideways)`.

### Task 6: Wicket pop-up: four first, More…

**Files:**
- Modify: `components/scorer/WicketModal.tsx`
- Test: `components/scorer/__tests__/WicketModal.test.tsx`

**Interfaces:**
- `TOP_DISMISSALS: DismissalType[] = ['bowled','caught','lbw','run_out']` (exported). The other six render under a `More…` button (`aria-expanded`).
- The list auto-expands when the delivery is not legal or it is a free hit (the cases where `allowedDismissals(delivery, isFreeHit)` restricts the set). Disallowed top types stay visible but disabled; disallowed More… types are hidden, as today (Review Focus 5).
- Delivery selector, runs-on-run-out and fielder steps are unchanged.

- [ ] **Step 1: Write failing tests**
  - Legal ball: `Bowled`, `Caught`, `LBW` and `Run out` are visible; `Stumped` is not visible until `More…` is clicked; after clicking, `Stumped` is visible and selecting it proceeds as before.
  - Free hit: `Run out` is enabled; `Bowled` is disabled; the More… list contains `Handled ball`/`Obstructing` per `allowedDismissals`.
  - Wide with only stumped / run out / … allowed: `Stumped` is reachable without hidden state (auto-expanded or visible).
- [ ] **Step 2: Run** `npx vitest run components/scorer/__tests__/WicketModal.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** Keep the existing `allowed` filter semantics. Only grouping and visibility change.
- [ ] **Step 4: Run** the WicketModal tests, `npx vitest run lib/cricket/__tests__/laws-matrix.test.ts` (if on a branch with it) and the scorer e2e → PASS.
- [ ] **Step 5: Commit** `feat(scorer): wicket pop-up shows the four common dismissals first`.

### Task 7: Other scorer screens at 320 px

**Files:**
- Modify (only where they overflow): `SetupBccXi.tsx`, `SetupOppXi.tsx`, `CaptainKeeperSetup.tsx`, toss/openers markup in `ScorerShell.tsx`, `InningsBreakFlow.tsx`, `professional/BallAnnotationPanel.tsx`, `HandoverModal.tsx`, the lock banner, the sync chip and the end-of-innings / end-of-match dialogs
- Test: `tests/e2e/scorer/scorer-screens-fit.spec.ts`

**Interfaces:** none new.

- [ ] **Step 1: Write the failing e2e.** At 320×568, walk setup 1–5 (reuse `setUpTwoASide`'s steps; screenshot is optional). At each step, assert `scrollWidth <= innerWidth` and that every visible `button` has a bounding box ≥ 44×44 (allow-list icon-only close buttons that already meet 44 via padding).
  - Then score to the innings break (2-a-side, all out quickly) and assert the same on the innings-break dialog.
  - Open each dialog under ⚙ Match options and assert the same.
  - For the professional annotation panel, create the match with `scoring_mode: 'professional'` via `tests/e2e/helpers/db.ts`, record one ball and assert the panel fits and `Skip` is in the viewport.
- [ ] **Step 2: Run** → note the failing steps.
- [ ] **Step 3: Fix** each overflow with the smallest CSS change: `min-width: 0`, wrapping, `max-height: 100dvh` + internal scroll on dialogs, and padding to reach 44 px. No redesign.
- [ ] **Step 4: Run** the spec plus the full e2e suite → PASS.
- [ ] **Step 5: Commit** `fix(scorer): setup, innings break and dialogs fit 320px screens`.

### Task 8: Docs, full verification, PR

**Files:**
- Modify: `CLAUDE.md` (Scorer Shell section: layout pieces, two-column rule, Undo confirm, 5+ picker, scorecard panel, wicket More…)
- Add: `docs/superpowers/specs/2026-12-03-responsive-scorer-design.md` and this plan to the commit

- [ ] **Step 1: Update CLAUDE.md.**
- [ ] **Step 2: Verify** `npm run lint`, `npx tsc --noEmit`, `npx vitest run`, `npm run db:reset && npm run test:integration`, `npm run db:reset && npx playwright test`, and `npm run build && E2E_PROD=1 npx playwright test tests/e2e/scorer` (the offline shell with the new layout). All must pass with 0 lint errors.
- [ ] **Step 3: Take screenshots** at the 5 sizes for the PR (not committed).
- [ ] **Step 4: Commit** docs, push `feat/responsive-scorer`, and open a PR against `fix/trial-walkthrough` (stacked on #17), with the screenshots summarised and the body ending in the Claude Code line.
