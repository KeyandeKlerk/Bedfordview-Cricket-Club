# Scoring flow redesign (design)

Status: Built (the Scorer Shell section of `CLAUDE.md` describes the result)

Approved mockups: `docs/superpowers/specs/2026-12-04-scoring-flow-mockups.html` (v2, open in a browser). Part 1, team
setup, is detailed in `2026-12-04-scorer-team-setup-design.md` and planned in
`docs/superpowers/plans/2026-12-04-scorer-team-setup.md`; this document covers the whole flow and supersedes part 1
where they differ (list order, below).

## Why

Clubs currently score in another app. They don't complain about it, but they don't care much for it either. The owner
wants ours to be better than that app without making scorers learn something new, so we take its familiar layout and
keep everything ours does that it doesn't.

**Methodology (owner):** ease of use and clarity while keeping full functionality.

## Goals

- A scorer who knows their app is at home at once: the same team-setup tabs, match card, batting and bowling tables,
  "comes into the attack" line, a big labelled pad and an extras row.
- Fewer taps than today and than their app: sensible picks are preselected (coach's XI, openers from the batting order,
  next batter, next bowler).
- Every state is clear at a glance: who is on strike, what is missing, what is saved, what the chase needs.

## Non-goals

- No server, RPC or data changes. Every write is the RPC it is today.
- No new stats or awards (e.g. no player of the match).
- Their Comment and Support tabs, jersey numbers and player ids are not copied.
- Professional-mode annotations (`BallAnnotationPanel`) are unchanged.

## Anti-goals

- Anything that makes a ball easier to record wrongly: the pad's 400 ms tap debounce, the saving overlay, prompts that
  replace the pad, and the laws checks stay.
- Losing offline behaviour: scoring offline, the queue, the offline banner and sync chip actions stay.
- A screen that scrolls on a 320×568 phone or between 320×568 and 1024×768 (today's guarantee).

## Approaches

- **A. Their familiar layout on top of our scoring logic (picked).** Re-skin and re-arrange the scorer UI; the
  recording handlers, lock, queue, validators and engine are untouched.
- B. Restyle only (keep today's arrangement). Cheaper, but scorers still meet an unfamiliar screen.
- C. A fresh design unlike either. Most freedom, but loses the "already at home" benefit the owner wants.

## Rule for every pick list

Names to choose from are in **alphabetical order by first name**. A preselected pick (coach's XI ticks, openers from
the batting order, the next batter, the suggested bowler) stays selected; in single-pick lists it is shown first and
the rest follow alphabetically. This replaces part 1's "opposition list by last played" order.

## The screens (as in the mockups)

1. **Teams** (step 1/3): a tab per side (`<name> n/xi`, ✓ when done); captain and keeper selects at the top of each tab;
   (C) and † on the ticked rows; our tab has the coach's XI ticked, search, short side; the opposition tab has "From
   previous matches" then new players (first name + surname); one line says what is missing; `Continue to toss →`.
2. **Toss** (2/3): as today, with the free-hit checkbox, and a summary that says who bats first.
3. **Openers** (3/3): on strike, non-striker (preselected from batting positions 1 and 2) and opening bowler (not
   preselected). `Start scoring →` needs a connection (as today).
4. **Scoring screen**, top to bottom:
   - Bar: `← Matches` and sync status: `● Online · all saved`, or `● Offline · N saved on this phone`; the sync chip's
     retry/discard actions appear here when attention is needed.
   - Match card: competition · overs, `● Live`, both teams with score and overs (the batting side highlighted), and one
     line: the chase (`Need R off B · req X.XX`) in the second innings, else run rate; `Free hit next ball` when it is.
   - Event line: the latest event: `<bowler> comes into the attack.` or the last wicket
     (`Khumalo c Botha b Adams 44 (41). Partnership 61.`); hidden when there is none.
   - Batting table: `Batting [⇅ Swap] R B 4s 6s SR`; the striker marked `*` and highlighted; (C) and †. The swap is a
     button in the header row, so it never covers a score or a name.
   - Bowling table: `Bowling O M R W Econ` for the current bowler.
   - This over: the ball dots (tap a ball to correct it, as today).
   - Pad, 4 columns: `0 Dot · 1 Single · 2 Two · Undo` / `3 Three · 4 Four · 6 Six · WICKET`; extras row
     `Wide · No ball · Bye · Leg bye · 5+`; bottom row `Scorecard · Edit ball · Match options`. Undo keeps its inline
     confirm. On a free hit the wicket key reads `WICKET (RO only)`. Penalty runs stay under Match options.
5. **Wicket**: bowled, caught, LBW and run out first, the rest behind `More…`; then the fielder (alphabetical,
   keeper and the bowler included) and second fielder or substitute as today; the confirm button reads the dismissal
   back (`Out — caught Botha, b Adams`). Who is out is asked only where the laws need it (run out, as today).
6. **Next batter** (replaces the pad): the last wicket in the event line; the next batter in the batting order is
   preselected and listed first, the rest alphabetically; `Send in <name>`.
7. **End of over** (replaces the pad): the over summary; the bowler who bowled the previous over from this end is
   preselected when they have overs left (and is not otherwise blocked); the bowler who just bowled is disabled; each
   row shows figures and, with a per-bowler limit, overs left; the rest alphabetical; `<name> to bowl`. Once picked,
   the event line says `<name> comes into the attack.`
8. **Innings break**: innings total and overs, top score, best bowling, extras; the target (`<side> need T to win`,
   overs and rate); `Rain? Revise target (DLS) →` (today's revise flow); `View full scorecard`;
   `Start <side>'s innings →` goes to openers.
9. **Chasing**: the same scoring screen; the card's line is the chase.
10. **Match complete**: the result line, scores, top score and best bowling; `View full scorecard`;
    `Correct a ball before finishing`; `Finish match and publish result` (`complete_match`, needs a connection).

Landscape and tablets keep today's `ScoringLayout` rules: two columns (card and tables left, pad right) and the
Match | Scorecard tabs on tablets held sideways.

## Calls I made (owner to check)

- **Strike after a wicket follows the laws, no question.** The mockup's "new batter / non-striker on strike" choice is
  dropped: the engine already decides strike by the laws, and asking risks a wrong answer. The prompt shows who will
  face; `⇅ Swap` fixes a rare mistake.
- **Who is out** is asked only for run outs, not for catches (the mockup showed it on a catch).
- On a 320×568 phone the event line and the bowling table's Econ column may be hidden to keep the pad full size.

- **⇅ Swap needs no server change.** Every recorded ball already carries its striker and non-striker, so a swap
  changes who the scorer's screen has on strike, and the next ball records it. Until that ball it is kept in the
  device's snapshot, so a reload keeps it. Undo of that ball puts the strike back as the log has it.
- **Edit ball** opens today's ball picker (`Correct a ball`, last ball first). Tapping a dot in This over still opens
  that ball directly. `Edit last ball` stays under Match options.
- **What gives on small screens, last to go first:** the pad (keys at least 44 px, never scrolls); then the batting
  table; then the bowler line; then the card (shrinks to one score line); then the over dots; then the event line.
- **The batting table shows the two batters at the crease.** The partnership comes from today's
  `state.currentPartnership`.
- **Pick lists show eligible players only:** not out, not retired out, no substitutes. Bowlers who can't bowl are
  shown disabled with today's reason (`Bowled 10 overs (the maximum)`, the bowler who just bowled, injured).
  "Previous over from this end" means the bowler of the over before last, taken from the recorded balls, so a
  corrected bowler counts. Nothing is preselected for the first two overs of an innings.
- **Batting order** is the match's batting positions: the order players were ticked on the team screen, with the
  coach's order first, as today. The list on that screen is shown alphabetically; the order ticked is still the
  batting order.
- **Labels and test ids may change.** The e2e specs move with the screens; the layout and fit specs keep their checks.

## Left to the builder

- Build order: part 1 (team setup, planned), then part 2 (scoring screen layout, wicket, next batter, end of over),
  then part 3 (innings break, match complete). Each part ships on its own.
- How to compress on short screens, as long as the layout specs (`scorer-layout.spec.ts`, `scorer-screens-fit.spec.ts`)
  pass and the keys stay at least 44 px.
- Reusing `MatchPanel`, `ScoringPad`, `RunButtons`, `ExtrasRow`, `WicketModal`, `PlayerSelectModal`,
  `InningsBreakFlow` versus replacing them.
