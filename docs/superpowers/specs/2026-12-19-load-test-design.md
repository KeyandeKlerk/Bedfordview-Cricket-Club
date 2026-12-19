# Load test: how many matches can a club score with X live viewers

Date: 2026-12-19 · Status: approved 2026-12-19 (thresholds 3 s to viewers, 1 s scorer save)

## Why

When a club signs up, the owner wants to quote one honest number: "your site handles N matches scored at the
same time with X people watching each, and stays responsive". The test exists to produce that number and to
show which part gives out first, so the number can be raised later.

Each club has its own Supabase project and Vercel app (fleet model), so capacity is **per club**: the test
measures one club's site.

## Goals

- One command that runs a stepped load test against a deployed club site and writes a report: a table of
  (matches × viewers per match) cells, each marked good or not, plus the first limit hit.
- Measures what a person would notice: the time for a ball to reach a viewer's screen, the time a scorer waits
  for a ball to save, failed reads, and refused live connections.
- Behaves like the real app: scorers go through the real scoring RPCs, viewers open the same live channel and
  run the same reloads as the match page.
- Leaves the target exactly as it found it (apart from append-only audit rows).
- Can be rerun against any club site (the trial now; a Pro project later for the number to quote).

## Non-goals

- Fixing the bottlenecks it finds. Likely candidates are already known (below); the fix is a separate project
  decided from the results.
- Real browsers, page rendering speed, or the scorer UI.
- Testing admin screens, the shop, or emails.

## Anti-goals (a failure even if it runs)

- The scorer experience is not measured, or looks fine when it isn't: scoring reliability is the product's
  first priority, so slow or refused ball saves must fail a cell outright.
- Test data left behind on the target, or a test season that becomes the site's current season, or demo
  matches/stats touched.
- A number limited by the laptop running the test, reported as the site's limit.

## Constraints

- First target: the trial club, https://tcc-trial.vercel.app, Supabase project `cc-trial`
  (ref `syueejocdmirtnjrybyk`). It is most likely on the **Free** plan (about 200 concurrent Realtime
  connections, low messages/second), so its result is a floor. The number to quote comes from a later run on
  the plan paying clubs get (Pro). The report must state the plan and compute size it ran on (given as flags;
  the script cannot read the plan).
- No new services; runs from the owner's laptop. Node 24, TypeScript.
- Data access follows the repo rule: queries through `lib/db` (the script imports `lib/db` and `lib/cricket`
  so it runs the exact queries the app runs).
- The service-role key is used only for setup and cleanup (fixtures, throwaway accounts), never by simulated
  scorers or viewers. It is read from the environment, never written to disk or into the report.
- Do not change the scoring RPCs, rules, or the live page in this project.

## What the app does today (what is being tested)

- **Viewer** (`app/matches/[id]/_components/LiveMatchView.tsx`): anonymous; `subscribeMatch` opens one
  Realtime channel with four `postgres_changes` listeners (matches, innings, ball_events filtered by match,
  and an **unfiltered** ball_events DELETE, so every undo in any match reaches every viewer). Any change
  schedules a refetch 250 ms later (coalesced): `getMatch`, `getScorecard`, `getInningsStates`, then
  `getAllMatchBalls` for the active innings. Polls every 15 s only while the channel is unhealthy. So each
  ball costs about 5 queries per viewer, including the scorecard views.
- **Scorer**: `acquire_scoring_lock`, heartbeat `renew_scoring_lock` every ~30 s, `start_match` (two XIs +
  toss), `start_innings`, `record_ball` with a client ball id and expected sequence, occasional
  `undo_last_ball`, `end_innings`, `complete_match`. No rate limit on scoring.
- **Page load**: a viewer arriving loads `/matches/[id]` from Vercel once (server-rendered).

## Approaches considered

1. **A Node/TypeScript script in the repo that behaves like the app (chosen).** Simulated scorers and viewers
   use supabase-js and `lib/db` directly, so the queries and the live channel are exactly the app's; thousands
   of viewers fit on one machine; no new tools. Trade-off: a viewer is not a browser (no rendering cost), which
   does not matter because rendering happens on the visitor's device, not the club's servers.
2. **k6.** Industry-standard reports, but the Realtime (Phoenix websocket) protocol would be hand-coded, the
   part most likely to be wrong, and it needs a tool installed.
3. **Real browsers (Playwright).** Most realistic, but one machine runs only a few dozen browsers.

The owner chose 1.

## Design

### Command

`npm run loadtest -- --target <site url> --ref <supabase project ref> [options]` (script under
`scripts/loadtest/`, TypeScript run with `tsx`, added as a dev dependency; `@/` resolved through the repo
tsconfig, `server-only` shimmed if a module needs it; Realtime in Node gets its `ws` transport). The Supabase
URL is `https://<ref>.supabase.co`; the anon and service-role keys are fetched with
`supabase projects api-keys --project-ref <ref>` (env overrides for a stack the CLI cannot reach, e.g. local),
held in memory only. Before anything is written it checks that the target's match page loads and references
the same Supabase URL, so `--target` and `--ref` cannot point at two different clubs. Safety: the run refuses
to start unless `LOADTEST_CONFIRM` equals the ref (same pattern as `PROVISION_CONFIRM`). Preflight also
checks `ulimit -n` against the most viewers the run could open and stops with the command to raise it.
`npm run loadtest -- --cleanup` removes leftovers of an interrupted run on its own, from the run file
`.loadtest/<ref>.json` (gitignored; ids only, never keys).

Options (defaults in brackets): `--matches` the match counts to try [1, 2, 4, 8], `--max-viewers` ceiling per
match [1000], `--step-minutes` [3], thresholds as flags (defaults in the pass rule), `--ball-seconds` seconds between balls per match [20: busier than a real T20 at
~35 s, so the result errs on the safe side], `--undo-rate` [0.02], `--page-loads` each viewer loads the match
page once on joining [on], `--plan` and `--compute` labels for the report [required], `--out` [report folder].

### Fixtures (setup)

All created with the service role through `lib/db` admin paths, all named with a `Load test` prefix and
recorded in a run file so cleanup can find them even after a crash:

- a team `Load test` and an opponent `Load test XI`; matches are friendlies (no competition) in the site's
  **existing** current season (the latest by start date), so no season is created and the current season
  never changes. While a run is going, the test players appear in that season's public stats; deleting the
  matches removes them (stats are views over the balls; pages are rendered per request);
- 11 + 11 players per side (club side as `players` rows in the load-test team's squad, opposition by name);
- one throwaway confirmed account per simulated scorer (created with the admin API, granted `scorer`),
  signed in one at a time with backoff on `429`, so auth rate limits only slow setup;
- one fixture per match slot, kick-off now, scoring module checked on (abort with a clear message if not).

### Simulated scorer (one per match)

Signs in once, takes the lock (heartbeat every 30 s), starts the match, and records balls on a timer with a
seeded random but **legal** outcome generator built on `lib/cricket` (dots, ones, twos, fours, sixes, wides,
no-balls, bowled/caught wickets; strike rotation and end-of-over swap from the engine; a new bowler each over
who did not bowl the last one; next batter after a wicket). At `--undo-rate` it undoes the last ball, then
records it again with a new id (as the app does). When an innings ends (overs or all out) it ends the innings,
starts the next, and at the end completes the match and starts a fresh one in the same slot, so every step
has live matches. Every write is timed. A save that fails is retried once after 1 s, as a scorer's phone would
(the offline queue replays the same ball id, so a retry is safe); a save still failing after the retry counts
against the step. A logic error (`INVALID_BALL`, `SEQUENCE_CONFLICT`, `NOT_LOCK_HOLDER`) is a bug in the
script, not load: it stops the run.

### Simulated viewer

Anonymous supabase-js client per viewer (its own websocket), joined in a ramp over the first 30 s of a step.
Optionally GETs `/matches/<id>` once. Opens the same channel as `subscribeMatch` (call it from `lib/db`) and
runs the same coalesced refetch (the same four reads). Records, per ball: when the Realtime event arrived and
when a refetch finished that contained that ball's id. Viewers persist across steps and are added on top
(step 2×100 keeps the first 1×100's viewers where possible).

### Measurements, per step

- **Ball to screen** (main metric): time from `record_ball` returning on the scorer to a viewer's refetch
  containing the ball; p50 / p95 / max across all viewers and balls. Same machine, same clock.
- **Realtime delivery**: `record_ball` return to the event arriving, and the share of balls a viewer never got
  an event for (missed; caught only by a later refetch or not at all).
- **Scorer save**: `record_ball` round trip p50 / p95 / max, and any failed write by error code.
- **Reads**: refetch round trip p50 / p95, error rate by code / HTTP status.
- **Connections**: channels that failed to subscribe or were closed (`CHANNEL_ERROR`, `TIMED_OUT`, `CLOSED`),
  with the server's reason when given (e.g. too many connections).
- **Page loads**: status and time for the Vercel page GETs.
- **Load generator health**: the laptop's CPU and event-loop delay. If event-loop delay p95 exceeds 200 ms the
  step is marked **"limited by the test machine"**, not by the site.
- **Baseline round trip**: before the run and between steps, the time of a trivial read from the laptop to the
  Supabase project with no load. Reported next to every timing (and the scorer-save rule allows for it, below),
  so home internet latency is not blamed on the site.

### Pass rule for a step

Good when, over the step: ball to screen p95 ≤ 3 s, missed events ≤ 1 %, read errors ≤ 1 %, scorer save p95
≤ 1 s plus the baseline round trip, no ball save failing after its retry, zero refused connections, and the
generator was healthy.

### Finding the limit

For each match count in `--matches`, the run searches for the most viewers per match that is still good:
start at 25 per match, double while good (25, 50, 100, …, up to `--max-viewers`), then halve the gap between
the last good and the first failing value until they are within 10 % or 10 viewers. Each probe is a fresh step
(all viewers leave, 15 s pause, the new count joins), so probes do not affect each other. A match count whose
25-viewer step already fails is recorded as "fails at 25" and larger match counts are still tried only if it
failed for a viewer-side reason. The answer per match count is the last good value; the headline is the table
of those ("1 match: 180 viewers · 2 matches: 90 each · 4 matches: 40 each"), plus the first limit hit at the
boundary.

### Report

Written to `docs/capacity/<date>-<target host>.md` (committed by hand when it is worth keeping) plus a JSON
file with every number. Leads with the answer (the most viewers per match for each match count, and the first
limit hit at the boundary, e.g. "Realtime connections refused at ~200"), then every probe (✓ / ✗ with the
reason), then the per-step metrics, then the run settings: target, plan, compute, ball pace, baseline round
trip, thresholds, date, git commit.

### Cleanup

In a `finally` and in `--cleanup`: complete or abandon live test matches, release locks, delete the test
matches (balls, innings, XIs follow), fixtures, players, team, season, opponent, and the throwaway accounts.
Then verify nothing with the `Load test` prefix remains and say so. Audit rows stay (append-only) and are
expected. While a run is going the test matches are visible on the trial's public `/matches` as live; that is
acceptable on the trial site.

## Known likely limits (to confirm or rule out)

- Every viewer refetches everything on every ball (~5 queries × viewers per ball).
- Undo events from any match reach every viewer of every match.
- The plan's Realtime caps (connections, messages per second): each ball produces 2–3 change events per
  viewer. On the Free trial this will probably be the first limit, which is expected: that run is a floor.
- The undo rate stays constant across steps, so the cross-match undo fan-out is part of what is measured.

## Left to the builder

- Exact module layout under `scripts/loadtest/`, how the grid and runs are coded, and the outcome generator's
  probabilities (realistic T20 mix).
- How setup creates players and accounts (through `lib/db` and `lib/db/admin`; the e2e helpers in
  `tests/e2e/helpers/` show the patterns).
- Unit tests for the pure parts (outcome generator legality against `validateBall`, percentile maths, the
  pass rule, the report table) in vitest; a short dry run of the whole script against the local stack
  (`--target http://localhost:3000`, tiny grid) as the integration check. No CI job.
- Reading the Realtime close reasons; how viewers are spread over websockets is fixed: one per viewer.
