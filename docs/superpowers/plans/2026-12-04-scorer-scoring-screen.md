# Scorer Scoring Screen (redesign part 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The scoring screen, wicket, next-batter and end-of-over prompts look and work as in the approved mockups.

**Architecture:** UI only, on top of the existing handlers (`submitBall`, `undoLastBall`, `deriveEffectivePositions`, the
queue, the lock). `ScorerTopBar` becomes a status bar + match card; `MatchPanel` becomes batting/bowling tables with a
Swap button; `RunButtons` / `ExtrasRow` / `ScoringPad` become the labelled 4-column pad, extras row and bottom row;
`PlayerSelectModal` gains a preselected pick, alphabetical order and a confirm button; `WicketModal` reads the
dismissal back. A strike swap is local state that the next ball records.

**Tech Stack:** React 19 client components, vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-scoring-flow-redesign-design.md` (mockups beside it)

## Global Constraints

- Methodology: ease of use and clarity while keeping full functionality. No server change.
- Never easier to record a wrong ball: the 400 ms tap debounce, the saving overlay, prompts that block the pad, Undo's
  inline confirm and the laws checks stay.
- No page scroll and every pad key ≥ 44 px from 320×568 to 1024×768 (`scorer-layout.spec.ts`, `scorer-screens-fit.spec.ts`);
  on small screens the event line goes first, then the over dots, then the card shrinks to one line.
- Pick lists: preselected pick first, the rest alphabetical by first name.
- Labels and test ids may change; specs move with them.

## Review Focus

1. A swap must apply to exactly the next ball and never resurface after that ball is undone — Task 3 tests.
2. The suggested bowler must never be one who is blocked (max overs, just bowled, injured) — Task 4 tests.
3. The pad must not move or shrink when the event line, free hit or banners appear — layout spec (Task 5).
4. Offline: swap, prompts and the pad work with the queue (no server read needed) — Task 3/4 tests use offline state.
5. Read-only (lock elsewhere / suspended): Swap, Edit ball and prompts' confirm are disabled — Tasks 2–4 tests.

---

### Task 1: The pad

**Files:** Modify `components/scorer/RunButtons.tsx`, `components/scorer/ExtrasRow.tsx`, `components/scorer/ScoringPad.tsx`,
`components/scorer/MatchPanel.tsx` (Undo leaves it), `components/scorer/ScorerShell.tsx` (wiring); tests
`components/scorer/__tests__/{RunButtons,ScoringPad}.test.tsx`, `MatchPanel.test.tsx`.

**Interfaces:**
- `RunButtons` props add `undo?: ReactNode`. Grid 4×2: `0 · 1 · 2 · undo` / `3 · 4 · 6 · wicket`. Each run key shows the
  digit and a word (`Dot, Single, Two, Three, Four, Six`); accessible name `"<digit> <word>"` (e.g. `"4 Four"`).
- `ExtrasRow` renders 5 columns: `Wide · No ball · Bye · Leg bye · 5+`; prop `onMore: () => void` for 5+.
- `ScoringPad` props add `undo: ReactNode`, `onScorecard`, `onEditBall`, `editDisabled?: boolean`; bottom row
  `Scorecard · Edit ball · ⚙ Match options` (each ≥ 44 px). 5+ moves into the extras row.
- `MatchPanel` no longer takes `undo`.
- Shell: `onEditBall` opens the existing ball picker (`setShowBallPicker(true)`), disabled when there are no balls or no
  write access; the top bar's Scorecard button moves to the pad.

- [ ] Step 1: tests — `RunButtons`: `'keys are labelled 0 Dot … 6 Six and keep the 400ms debounce'`, `'undo and wicket fill the right column'`;
  `ScoringPad`: `'extras row has Wide, No ball, Bye, Leg bye, 5+'`, `'bottom row: Scorecard, Edit ball, Match options call their handlers'`,
  `'a prompt replaces runs and extras but not the bottom row'`.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: `npx vitest run components/scorer` → PASS (update shell/flow tests that
  click runs by digit to the new names). Step 5: commit `feat(scorer): labelled pad with Undo and Wicket on the right`.

### Task 2: Status bar and match card

**Files:** Modify `components/scorer/ScorerTopBar.tsx`, `ScorerShell.tsx`; test `ScorerTopBar.test.tsx`.

**Interfaces:** `ScorerTopBar` props: `{ backHref, syncStatus: 'saved' | 'syncing' | null, competition?: string, oversLimit: number,
battingName, bowlingName, runs, wickets, oversDisplay, inningsNumber, target: number | null, chase: string | null,
runRate: string, freeHit: boolean, isDls, lastOver }`.
- Bar: `← Matches` link and, online, `● Online · all saved` (`syncStatus 'saved'`) or `● Online · N to sync` (shell passes
  the text); offline the existing offline banner stays (testids unchanged) and the bar shows nothing.
- Card (`data-testid="score-header"`, keeps `chase-line`): `<competition> · <n> ov` and `● Live`; the batting row
  (highlighted) `<name> R/W (O ov)`; the other row `Yet to bat` (innings 1) or `Target T` (innings 2); one line:
  chase text, else `Run rate X.XX`; `Free hit next ball` appended when `freeHit`; `Last over`; DLS marker as today.
- The full-width ⚡ FREE HIT banner goes (the card line and the `WICKET (RO only)` key carry it).

- [ ] Steps: tests `'shows both teams, the batting side highlighted'`, `'innings 2 shows the target and the chase line'`,
  `'free hit and last over appear in the card line'`, `'online with nothing queued shows all saved'` → FAIL → implement →
  PASS → commit `feat(scorer): match card and status bar`.

### Task 3: Batting and bowling tables, Swap, event line

**Files:** Modify `components/scorer/MatchPanel.tsx`, `ScorerShell.tsx`; test `MatchPanel.test.tsx`,
`ScorerShell.flows.test.tsx` (swap).

**Interfaces:**
- `MatchPanel` props add `onSwap?: () => void`, `swapDisabled?: boolean`, `event?: string | null`. Renders: event line
  (when given), batting table `Batting [⇅ Swap] · R B 4s 6s SR` (two batters at the crease, striker `*` highlighted, (C)/†),
  bowling table `Bowling · O M R W Econ` (current bowler), then This over dots. The `full`-detail extras (partnership,
  previous overs, bowlers so far) stay on tall screens.
- Shell: `strikeSwap: string | null` = the id of the last ball (or `'start'`) when Swap was tapped; while it equals the
  current last-ball key, striker and non-striker are swapped in `deriveEffectivePositions`' output. `submitBall`,
  `undoLastBall` and any correction clear it. Saved in the offline snapshot (`ShellState.strikeSwap`).
- Event: the last ball's wicket (`dismissalShortText` + `R (B)`), else `<bowler> comes into the attack.` when this
  over has no balls yet and the bowler has not bowled in the innings, else none.

- [ ] Steps: tests `'Swap swaps the striker for the next ball only'` (swap → next ball's `batter_id` is the other batter;
  after it, strike follows the log), `'undoing the ball after a swap does not bring the swap back'`,
  `'Swap is disabled read-only'`, `'the event line shows the last wicket, or a new bowler coming into the attack'`,
  `'tables show R B 4s 6s SR and O M R W Econ'` → FAIL → implement → PASS → commit
  `feat(scorer): batting and bowling tables with a strike swap`.

### Task 4: Prompts — next batter, next bowler, wicket read-back

**Files:** Modify `components/scorer/PlayerSelectModal.tsx`, `WicketModal.tsx`, `ScorerShell.tsx`; tests
`PlayerSelectModal.test.tsx` (new), `WicketModal.test.tsx`.

**Interfaces:**
- `PlayerSelectModal` props add `preselectedId?: string | null`, `confirmLabel: (name: string) => string`, `subtitle?: string`.
  Rows: preselected first, the rest alphabetical by display name (`localeCompare`, base); tapping a row selects it;
  a confirm button (`confirmLabel(name)`, disabled until a selectable row is chosen) calls `onSelect`. Blocked rows
  stay visible, disabled, with their reason; rows show `figures` / `overs left` when given (`details?: Record<id, string>`).
- New batter: `preselectedId` = the candidate with the lowest `batting_position` who has not batted; confirm
  `Send in <name>`; subtitle `Next in the order first`.
- Next bowler: `preselectedId` = the bowler of the over before last (from the recorded balls), when not blocked and not
  the bowler who just bowled; none for overs 1–2; details `O-M-R-W · N left` (N left only with a per-bowler limit);
  confirm `<name> to bowl`.
- `WicketModal` final confirm reads the dismissal back: `Out — <dismissalShortText of the pending ball>` (e.g.
  `Out — c Botha b Adams`).

- [ ] Steps: tests `'preselected first, the rest alphabetical'`, `'confirm is disabled until a pick, then calls onSelect'`,
  `'blocked rows show their reason and cannot be picked'`, shell `'after a wicket the next batter in the order is preselected'`,
  `'at the end of over 3 the bowler of over 2 is preselected when they have overs left'`,
  `'no bowler is preselected when the over-before-last bowler has reached the limit'`,
  `WicketModal 'the confirm button reads the dismissal back'` → FAIL → implement → PASS → commit
  `feat(scorer): prompts preselect the next batter and bowler`.

### Task 5: Layout specs, e2e helpers, docs

**Files:** `tests/e2e/helpers/scorer-ui.ts` (`ball`/`tap` map run digits to the new names; prompts confirm),
`tests/e2e/scorer/scorer-layout.spec.ts` (`PAD_BUTTONS` = new names incl. `Scorecard`, `Edit ball`), `scorer-screens-fit.spec.ts`,
every scorer spec that picks a batter/bowler (now select + confirm), `CLAUDE.md` (Scorer Shell section).

- [ ] Steps: update helpers/specs; `npm run db:reset && npx playwright test tests/e2e/scorer tests/e2e/admin` → PASS;
  prod build + `E2E_PROD=1 npx playwright test` → PASS; `npx tsc --noEmit`, `npm run lint`, `npx vitest run` green;
  commit `test(e2e): scoring screen redesign; docs`.
