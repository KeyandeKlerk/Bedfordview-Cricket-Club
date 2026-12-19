# Scorer team setup: one screen, both sides (design)

Status: Built (`components/scorer/TeamSetup`)

Part 1 of the scorer redesign. Part 2 (the scoring screen layout) is a separate design.

## Why

Clubs currently score in another app. The aim is to be better than that app without making them learn something new. Its
setup puts both teams on one screen, as tabs side by side. We do it as three separate screens: our XI, then the
opposition XI, then captain and keeper for both. The owner prefers their screen, with captain and keeper above each
side's players.

**Methodology (owner):** ease of use and clarity while keeping full functionality. Every choice below is judged by
fewer taps and clearer state, and nothing ours does today is dropped to get there.

## Goals

- One team-setup screen before the toss, with a tab for each side.
- Captain and keeper picked at the top of each tab, from that side's ticked players.
- Keep everything ours does that theirs doesn't: the coach's selected XI pre-ticked, the opponent's list from earlier
  matches, typed new players (first name + surname), short sides, offline, editing the teams before the first ball.

## Non-goals

- No change to the server or the data sent: `start_match` / `amend_match_setup` get the same XIs, flags and toss.
- No change to the toss, openers or scoring screens (part 2).
- No jersey numbers or player ids on the cards (their app shows them; we don't hold jersey numbers).

## Anti-goals

- A scorer must never lose a typed or ticked player by switching tabs.
- Never more taps than today for the common case (coach selected our XI, opposition mostly returning players).

## Approaches

- **A. One screen with two tabs (picked).** Replaces the three steps; both sides stay in memory while switching tabs.
- B. Keep the XI steps and move captain/keeper onto each XI step. Fewer changes, but still no side-by-side view, which
  is what the owner liked.
- C. Both sides side by side as columns on tablets, tabs on phones. Later, if wanted; tabs work on every size.

## The screen

```
 Team setup                                   step 1 of 3
[ Bedfordview  11/11 ✓ | Reiger Park  9/11 ]   ← tabs; ✓ when that side is complete
 Captain [ J. Smith ▾ ]     Keeper [ P. Naidoo ▾ ]
 Search…
 ☑ J. Smith (C)      ☑ P. Naidoo (†)    ☐ …
 Opposition tab: "From previous matches" list, then New players (first name | surname), + Add player
 ☐ Short side (fewer than 11, at least 2)
 [ Continue to toss → ]   Reiger Park: 2 more players, pick a keeper
```

- **Tabs.** Our side first. Each tab shows the side's name and count, with ✓ when complete. Switching keeps all state.
- **Captain / Keeper.** Two selects at the top of each tab, listing only that side's ticked players. Unticking the
  captain or keeper clears that choice. Ticked rows show (C) and (†). Both are still required for both sides, as today.
- **Players.** Our tab is today's `SetupBccXi` list (coach's selection pre-ticked, search, batting order = tick order).
  The opposition tab is today's `SetupOppXi` (list ticks, typed rows, duplicate note).
- **Continue.** Enabled once both sides are complete: the right count (or short side 2..xi), with captain and keeper.
  While disabled, one line says what is missing, side by side. Continue goes to the toss.
- **Opening tab.** Our tab first. If the coach's selection already fills it, open on the opposition tab.
- **Editing before the first ball** opens the same screen with both sides filled in.
- **Read-only** (lock held elsewhere or club suspended): the same read-only notice as today's setup steps.
- Fits 320 px wide with no sideways scroll; the Continue bar stays on screen.

## Left to the builder

- Phase names: replace `setup_bcc_xi` / `setup_opp_xi` / `captain_keeper` with one `setup_teams` phase in
  `lib/cricket/phases.ts`, or keep the names and route all three to the new screen. Either is fine; the step header
  becomes "1 of 3" (teams, toss, openers).
- Reuse the two list components as the tab bodies; `CaptainKeeperSetup` goes away.
- E2E helpers (`tests/e2e/helpers/scorer-ui.ts`) and every spec that walks setup move to the new screen.
  `scorer-screens-fit.spec.ts` covers the screen at 320 px.
