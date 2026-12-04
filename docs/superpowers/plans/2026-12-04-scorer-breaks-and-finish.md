# Scorer Breaks and Finish (redesign part 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The innings break and match complete screens look and work as in the approved mockups (stage 3).

**Architecture:** UI over the existing RPCs. A small pure module summarises an innings (top score, best bowling,
extras, provisional result). `InningsBreakFlow` gets the summary and target cards; the match complete screen gains a
review step: ending innings 2 no longer calls `complete_match` at once, the scorer sees the result, may correct a ball
(`correct_ball` is allowed on a closed innings while the match is in progress), then finishes.

**Tech Stack:** React 19, vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-scoring-flow-redesign-design.md` (steps 8 and 10; mockups beside it)

## Global Constraints

- Ease of use and clarity while keeping full functionality. No server change.
- Finishing (`complete_match`) needs a connection and write access; nothing publishes without the scorer's tap.
- Screens fit 320×568 (`scorer-screens-fit.spec.ts`), buttons ≥ 44 px.
- The result shown before finishing is provisional (the server writes the published one).

## Review Focus

1. A correction made on the review screen must update the shown result and never leave the match unfinishable.
2. Reload after innings 2 ended (not finished) lands on the review screen, not the scoring pad.
3. DLS: the target card and provisional result use the revised target.
4. Read-only / offline: Finish, Correct a ball and Start innings are disabled with the reason.

---

### Task 1: Innings summary helpers

**Files:** Create `lib/cricket/inningsSummary.ts`; test `lib/cricket/__tests__/inningsSummary.test.ts`.

**Interfaces:**
- `topScore(state, name) → string | null` — `"M. Khumalo 44 (41)"` style: `<name> R(*) (B)`; `*` when not out; ties → fewer balls.
- `bestBowling(state, name) → string | null` — `<name> W-R`; most wickets, then fewest runs; null when nobody bowled.
- `extrasText(extras) → string` — `"14 (w 8, nb 3, lb 3)"`; zero kinds left out; `"0"` when none.
- `provisionalResult({ target, runs, wickets, allOut, chasingName, defendingName }) → string` — runs ≥ target →
  `<chasing> won by N wicket(s)` (N = allOut − wickets); runs = target − 1 → `Match tied`; else
  `<defending> won by N run(s)` (N = target − 1 − runs).

- [ ] Tests: `'top score marks not out and prefers fewer balls'`, `'best bowling: most wickets then fewest runs'`,
  `'extras text lists only the kinds given'`, `'provisional result: chase won, tie, defended'` → FAIL → implement → PASS →
  commit `feat(scorer): innings summary helpers`.

### Task 2: Innings break screen

**Files:** Modify `components/scorer/InningsBreakFlow.tsx`, `ScorerShell.tsx`; test `InningsBreakFlow.test.tsx`.

**Interfaces:** props add `battingName`, `chasingName`, `playerName` (exists), `onScorecard: () => void`.
- Summary card: `<battingName> innings`, `R/W (O ov)`, `Top score`, `Best bowling`, `Extras`.
- Target card: `<chasingName> need T to win`, `<n> overs · <T/n> an over`, button `Rain? Revise target (DLS) →` that
  reveals today's DLS panel (now offered whatever the first innings' length).
- `View full scorecard` (the shell's scorecard dialog), footer `Start <chasingName>'s innings →` → openers step.
- [ ] Tests: `'shows the innings summary'`, `'the target card says who needs what'`, `'DLS is behind the revise link'`,
  `'View full scorecard calls onScorecard'`, `'Start <side>'s innings goes to the openers'` → FAIL → implement → PASS →
  commit `feat(scorer): innings break summary and target`.

### Task 3: Match complete review

**Files:** Modify `ScorerShell.tsx`; test `ScorerShell.flows.test.tsx`.

- Ending (or declaring) innings 2 goes to `match_complete` without `complete_match`.
- Not yet finished: Result card (`Result`, provisional result, `R/W (O ov) · target T`), Top score / Best bowling of
  innings 2, `View full scorecard`, `Correct a ball before finishing` (ball picker → correction, online),
  footer `Finish match and publish result` (`complete_match`; disabled offline / read-only with the reason).
- Finished: as today (server result text, `View Scorecard →`).
- [ ] Tests: `'ending innings 2 shows the review, not the published result'`, `'Finish match publishes the result'`,
  `'a correction on the review screen updates the result'`, `'Finish is disabled offline'` → FAIL → implement → PASS →
  commit `feat(scorer): review the result before finishing the match`.

### Task 4: E2E and docs

**Files:** `tests/e2e/scorer/full-match.spec.ts`, `scorer-screens-fit.spec.ts`, any spec that ends a match; `CLAUDE.md`.
- [ ] Update specs (`Start <side>'s innings →`, `Finish match and publish result`); db reset + scorer/admin e2e → PASS;
  prod build + full e2e → PASS; tsc, lint, vitest green; commit `test(e2e): breaks and finish; docs`.
