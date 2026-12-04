# Scorer Openers (redesign part 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** The openers step (spec step 3) for both innings: `On strike` and `Non-striker` preselected from batting
positions 1 and 2, `Opening bowler` not preselected, chosen from the same alphabetical pick sheet as every other prompt.

**Architecture:** One `OpenersPicker` (three rows, each opening `PlayerSelectModal`) used by the innings 1 openers step in
`ScorerShell` (replacing `SearchSelect`) and by `InningsBreakFlow`. `resolveOpeners(batters, striker, nonStriker)` fills
an unset slot from the batting order (never the batter in the other slot).

**Spec:** `docs/superpowers/specs/2026-12-04-scoring-flow-redesign-design.md` (step 3; rule for every pick list)

## Global Constraints
- No server change. `Start Scoring →` still needs a connection. Screens fit 320×568; rows ≥ 44 px.

## Review Focus
1. A preselected opener must be a non-substitute of the batting side, and the two openers never the same player.
2. Amending the XI (← Amend XI) after a preselection must not keep a player who left the XI.

### Task 1: OpenersPicker
Files: create `components/scorer/OpenersPicker.tsx`; test `components/scorer/__tests__/OpenersPicker.test.tsx`.
- `resolveOpeners(batters, striker, nonStriker) → [string | null, string | null]`; `PlayerSelectModal` purpose `opener`
  (title `Choose Opener`). Rows are buttons named `<label> <name or Choose…>`.
- Tests: `'resolveOpeners fills both slots from batting positions 1 and 2'`, `'resolveOpeners never repeats a batter
  and ignores players not in the list'`, `'rows: On strike and Non-striker preselected, Opening bowler not'`,
  `'the sheet lists the current pick first, the rest alphabetical, and confirms a change'`.
  Commit `feat(scorer): openers picker preselects the batting order`.

### Task 2: Use it in both innings; e2e; docs
Files: `ScorerShell.tsx`, `InningsBreakFlow.tsx` (+ tests), `ScorerShell.io.test.tsx`, `tests/e2e/helpers/scorer-ui.ts`,
`full-match.spec.ts`, `scorer-screens-fit.spec.ts`, `CLAUDE.md`.
- Tests: InningsBreakFlow `'openers are preselected from the batting order'`; shell `'innings 1 openers are
  preselected from the batting order'`. Full e2e on a production build. Commit `feat(scorer): openers from the batting order in both innings`.
