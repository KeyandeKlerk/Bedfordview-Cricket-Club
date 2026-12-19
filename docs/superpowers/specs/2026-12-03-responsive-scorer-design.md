# Responsive UI: scoring screen redesign and site-wide fixes

Date: 2026-12-03 · Status: approved by the owner 2026-12-03; built

## Intent

The app must work easily on every screen from small phones (320 px wide, iPhone SE) to tablets. The scoring
screen matters most: it must be intuitive for occasional volunteer scorers (parents, players taking a turn) while
keeping every function it has today. Scorers mostly hold a **phone upright**. A **tablet sideways** is the second
case, and a phone sideways should at least work.

Why now: the pilot club starts soon. Screenshots taken at 320/390/844-landscape/768/1024-landscape on 2026-12-03
showed:

- **320 × 568:** the run buttons fall below the fold; 4, 5 and 6 need a scroll mid-over.
- **Phone sideways (844 × 390):** only the score and extras are visible; the run pad and Wicket are off-screen.
- **Tablets:** they work, but use a phone-width column centred with empty sides.
- **Undo:** a large red button between the extras and Wicket (easy to hit by accident). Penalty has a full row.
- **Admin header:** the notification bell overlaps the menu button on phones.

## Goals

1. The scoring screen fits with **no scrolling** at every size down to 320 × 568. The run pad, extras and Wicket
   are always in the bottom half (thumb zone) when upright.
2. The same functions as today, reorganised (owner-approved layout "A"):
   - **Top bar:** score, overs, run rate, the chase line in innings 2 ("Need 42 off 44 · target 129"), a
     **Scorecard** button and the options (⚙) icon.
   - **Batters:** striker marked; runs (balls). **Bowler:** figures.
   - **This over:** the ball dots stay tappable to correct a ball, as now. A small **Undo** button sits next to the
     dots and confirms first ("Undo the 4?").
   - **Extras row:** Wide · No ball · Bye · Leg bye. Each opens the existing quick pop-up for the runs (no change in
     how extras work).
   - **Run pad:** 0 1 2 3 / 4 6 **WICKET** (Wicket double width; 4 and 6 keep their colours).
   - **Bottom row:** **5+** (5, 7 and more: all-run fives and overthrows) and **⚙ Match options**. Penalty runs are rare, so they sit first under Match options (off whenever the pad couldn't record a ball).
3. **Scorecard without leaving the scorer.** Both innings: batting with how out, bowling, extras, fall of wickets,
   partnerships.
   - **Phone (upright or sideways):** a full-height panel from the top-bar button; swipe down or ✕ closes it.
   - **Tablet sideways:** a **Match | Scorecard** tab on the left half; the pad stays live.
   - Opening it never drops the lock or reloads anything.
4. **Sideways layouts** (owner-approved mockup):
   - **Tablet sideways:** two columns.
     - **Left (Match tab):** the batters with the partnership and last wicket; the bowler and this over, with Undo;
       the previous two overs; the bowlers so far.
     - **Right:** the extras row, the run pad and the bottom row, sized up.
   - **Phone sideways:** the same split, compact.
   - **Tablet upright:** the phone layout, larger.
5. **Wicket pop-up:** Bowled, Caught, LBW and Run out as large buttons first. The other six (Stumped, Hit wicket,
   Handled ball, Obstructing, Retired hurt, Retired out) go under **More…**. The delivery (legal / wide / no ball)
   and the runs on a run out stay as they are, and the rules that grey out impossible dismissals are unchanged.
   Nothing is removed.
6. **The other scorer screens fit small screens too:** setup steps 1–5, the innings break, the end-of-innings and
   end-of-match dialogs, the professional-mode annotation panel, the handover and lock banners and the sync chip.
   These keep their current design and are only fixed where they overflow, scroll sideways or have targets smaller
   than 44 px.
7. **Site-wide fixes (part 2, not a redesign).** Every public, member and admin page is checked at 320, 390, 768
   and 1024 widths. Fix:
   - anything that overflows, scrolls sideways, or has a tap target under 44 px;
   - the bell / menu overlap;
   - pages that waste a tablet's width where a second column helps. Scorecards on `/results/[id]` and
     `/matches/[id]` should put batting and bowling side by side at ≥ 900 px.

## Non-goals

- No change to how anything is recorded: `record_ball`, undo/correct, the lock, the offline queue and the validators
  are untouched. Extras keep the pop-up model ("A"); the toggle/modifier model ("B") was rejected.
- No new scoring features beyond the 5+ picker (which exposes what the server already accepts).
- No visual rebrand: the colours, fonts and dark theme stay.
- No native app or PWA install prompt.

## Anti-goals (a failure even if it "works")

- A scorer can tap Undo, End innings or anything destructive by accident.
- The layout jumps while scoring: the pad must not move when the batters, a banner or the sync chip change.
- Any scoring e2e journey or unit test has to be weakened to pass.
- A scorer needs to scroll to reach a run button on any supported size.

## Constraints

- Next.js 16 / React 19 and the existing styling approach: global CSS variables plus scoped `<style>` blocks and
  inline styles. Don't add a CSS framework.
- Tap targets ≥ 44 × 44 px. The run pad keeps the 400 ms double-tap guard (`RunButtons` `DEBOUNCE_MS`).
- Dialogs follow the project rule: `DialogFrame` / `useDialogA11y` (focus in, Tab trapped, Escape closes and
  returns focus).
- Accessibility: every control keeps an accessible name; existing test selectors (button names such as `'1'`,
  `'Wide'`, `'No Ball'`, `'⚙ Match options'`, testids `score-header`, `lock-banner`, `sync-chip`, `offline-note`)
  stay stable or are updated in the same change, with no behaviour change.
- Offline shell: the redesigned page must still work when served from the service worker cache, so it can't depend
  on anything fetched at runtime that isn't cached.

## Approaches considered

1. **New layout components over the existing scoring logic (chosen).** Split the scoring screen's markup into
   pieces: top bar, match panel, scorecard panel, pad, bottom row. One CSS-grid layout arranges them by size and
   orientation. All state, handlers and RPC calls stay in `ScorerShell`, and the pieces take props/callbacks.
   Existing tests guard the behaviour; new viewport screenshot checks guard the layout.
2. **Restyle only.** Add media queries to the current markup and pin the pad. Rejected: the sideways split, the
   scorecard tabs and moving Undo all need markup changes, so it degrades into approach 1 done piecemeal.
3. **Rewrite the scorer.** Rejected: it risks the scoring reliability hardened over the last weeks for no visible gain
   over approach 1.

## Decided by the owner

- Phone upright is the primary device; tablet sideways is supported; phone sideways must work.
- Layout A (extras via a quick pop-up), with the arrangement in goal 2.
- The tablet-sideways left panel content in goal 4.
- Full scorecard from both upright and sideways views (goal 3).
- Wicket pop-up with four common dismissals first, the rest under More… (goal 5).
- Site-wide: fix problems and use tablet width where it helps, but don't redesign (goal 7).
- Approach 1.

## Builder's questions, settled (designer's calls; the owner can overrule)

- **Undo confirm and tests:** the confirm step is an intended behaviour change. Scorer e2e specs and unit tests that
  undo gain a confirm click in the same change; nothing else about their assertions changes.
- **Phone sideways left column:** shows only the batters, the bowler's figures and this over with Undo (as in the
  mockup). The partnership, previous overs and bowlers so far are tablet-only, and the Scorecard panel has them.
  The left column may scroll internally; the pad column never scrolls.
- **Where everything else lives (checked in the code):**
  - The contextual prompts that appear in place of the pad stay there: **Select new batter**, **Change bowler** and
    **End innings** when the innings is over.
  - Everything else is already under ⚙ Match options (end innings early, declare, abandon, edit overs, correct
    bowler, bowler injured, edit last ball, correct a ball, hand over, DLS), or a ball-dot tap, and stays there.
- **Wide admin tables:** a horizontally scrollable wrapper around the table itself is fine. The page must not
  scroll sideways. No conversion to cards.
- **Shipping:** two PRs. The scorer (part 1) lands first and does not wait for part 2.
- **Scorecard offline:** shows what the device has: the current innings from the scorer's state, plus earlier
  innings if the panel loaded them online. Otherwise a short "Full scorecard needs a connection" line.
- **320 × 568 conflicts:** no scrolling wins. Every control stays ≥ 44 px; the run keys may shrink towards 44 px
  before anything scrolls.

## Left to the builder

- **Breakpoints.** Suggested: upright compact < 600 px wide; two-column when the width ≥ 1.2 × the height and the
  width ≥ 640 px (phone and tablet sideways). Use the viewport's real height (`dvh`) so mobile browser bars don't
  push the pad off-screen.
- **Component boundaries and file names** within `components/scorer/`.
- **Scorecard panel data:** reuse the scorecard rendering of the public match page where it can be shared. Read
  the second innings from the scorer's state and the server (`getScorecard`); it is read-only.
- **5+ picker range** (suggested 5–9). Confirm what `record_ball` accepts for `runs_off_bat`.
- **Verification:**
  - a Playwright spec that opens the scoring screen at 320×568, 390×844, 844×390, 768×1024 and 1024×768 and asserts
    every run button, Wicket and the extras are within the viewport without scrolling;
  - checks that the scorecard opens and closes, and that the wicket More… path works;
  - the site-wide pass gets a similar overflow check (no horizontal scroll) across the main routes.
