# Modules, teams and regions (roadmap design)

Status: **approved by the owner, 2026-12-16**. This is the umbrella plan. Each checkpoint gets its own short spec and implementation
plan when it is picked up. Stages 1 to 3 are built and merged (2026-12-19); Stage 4 waits for an interested region.

## Why

The owner wants to sell one product to cricket clubs, schools and regional bodies, each taking only the parts they want
(a school may want scoring and stats without a shop; another client only the shop). The work must be splittable: some
checkpoints now, others later, with the product sellable after each one.

## Goals

- Any sensible mix of modules can be switched on or off per client, by the operator, without a code change.
- Teams are a real thing (1st XI, U15A), not implied by a competition.
- A region can see fixtures, results and tables across its clubs without seeing private club data.
- Existing clients notice no change when a checkpoint ships, except where it says so.

## Non-goals

- Third-party plug-ins, or different code per client.
- One shared database for all clients. Each client keeps its own (isolation, backups, POPIA).
- Sports other than cricket.
- Self-service sign-up and automatic billing. The operator still provisions and invoices.

## Anti-goals

- Switching a module off ever deletes or traps data.
- A switch that only hides a button. The database must refuse it too.
- A client that cannot finish something already under way (a live match, a paid order).

## Approaches

| Decision | Options | Choice |
|---|---|---|
| Optional parts | Plug-ins (separate packages) · **switches in one app** · separate apps | **Switches.** Extends the working `club_entitlements` system. Plug-ins mean a different build per client to test and support |
| Teams | Keep competition = team · add a team label to competitions · **a `teams` table** | **Table.** One side plays in several competitions, two sides can share one, and competitions are recreated every season, so only a table keeps a team's history |
| Regions | One database for all clubs · **a hub reading from clubs** · regional admins logging in to each club | **Hub.** Keeps children's and medical data inside each club, and clubs outside a region are unaffected |

---

## Part A: Modules

### The modules

`Core` is always on: accounts, roles, people, branding, contact, privacy/POPIA, audit, notifications.

| Module | Key | Contains | Needs |
|---|---|---|---|
| Matches | `matches` (new) | Fixtures, results, opponents, grounds, seasons, competitions, calendar, sharing | – |
| Scoring and stats | `scoring` (new) | Scorer, live pages, scorecards, stats, records | Matches |
| Professional scoring | `professional_scoring` | Wagon wheel, pitch map, annotations | Scoring |
| Analytics | `analytics` | Matchups, phases, partnerships | Scoring |
| Team management | `team_management` (new) | Availability, selection, reliability | Matches |
| Memberships | `memberships` (new; today inside `shop`) | Fees, renewals, outstanding fees | – |
| Shop | `shop` | Products and orders (kit) | – |
| Juniors | `juniors` | Guardians, dependants, age groups, safeguarding | – |
| Media | `media` (new) | News, gallery | – |

Future features (attendance, rosters, bookings, sponsors, documents, league export) each arrive with their own key.

### Rules

1. **One registry.** `lib/modules.ts` replaces `lib/features.ts`: key, label, what it needs, its admin sections, public
   pages and menu links. The menu, admin navigation, page guards, dashboard, setup checklist and cron jobs all read it.
   It is mirrored by `private.known_features()` and by `scripts/lib/provision.mjs`; a test compares all three.
2. **Dependencies are enforced by the database.** Analytics without scoring is refused with `INVALID_INPUT`.
3. **Off means:** no menu link; public page is "not found"; staff see the existing "isn't on your club's plan" message;
   writes raise `FEATURE_DISABLED`; its scheduled jobs and notifications stop.
4. **Data is kept.** Switching back on restores everything. `export_my_data` and erasure ignore switches.
5. **Work under way can finish.** A match in progress can be scored to the end; existing orders can still be paid,
   fulfilled or refunded; an existing membership runs to its end date.
6. **Missing key = off**, as today. So the migration that adds a key sets it to `true` for every existing client, and
   provisioning requires every key to be stated.
7. **Cross-module settings go quiet.** "Membership required for selection" does nothing while Memberships is off.

### Bundles

Bundles are presets that fill in the switches; the switches stay the truth.

| Bundle | Modules |
|---|---|
| Store | Shop, Memberships |
| Scoring | Matches, Scoring |
| School | Matches, Scoring, Team management, Juniors, Media |
| Club | School + Memberships, Shop |
| Club Pro | Club + Professional scoring, Analytics |

Names, contents and prices are the owner's to change.

---

## Part B: Teams

### Today

A competition stands in for a team. It carries `category` (senior/junior), belongs to one season, and the stats views take
the team category from it. `save_selection` rejects any player whose `is_junior` differs from the competition's category,
so **a junior can never be picked for a senior side**.

### Design

- **`teams`**: name, short name, `category`, optional `age_group`, order, active. Lives across seasons.
- **`team_competitions`**: which teams are entered in which competition.
- **`matches.team_id`**: the side playing. `matches.competition_id` becomes optional, for friendlies.
- **`team_players`**: the squad per team and season. A player can be in several squads. A squad is a starting point for
  selection, never a limit.
- A competition goes back to meaning a league or cup: its playing conditions and, if it has one, its age limit.

**Who can be picked:** adults are never eligible for junior teams (unchanged). Juniors become eligible for senior teams,
with a visible "junior playing up" note. Junior name display still follows the player, whichever team they play for.

**Moving existing data:** one team is created per competition name and category, across seasons, and every match is
linked to it. That will produce too many teams (a league and a cup are often the same side), so admins get a "Review your
teams" screen to rename and **merge** teams. No match or statistic changes.

**Team coaches (separate checkpoint):** `team_staff` links a coach to teams. A club setting, off by default, limits
coaches to their own teams. Off = exactly today's behaviour. This touches many permission rules, so it ships alone.

---

## Part C: Regions

A **hub** is its own deployment with its own database, for a region, league or schools body.

- Each club exposes a read-only, versioned feed of **already public** data: fixtures, results, scorecards, team names,
  statistics. Junior display rules are applied before anything leaves the club. Never sent: dates of birth, contact,
  medical, guardian, safeguarding or payment data.
- The hub fetches from its member clubs on a schedule with a key per club. A club can leave by revoking its key.
- If a club is offline the hub shows its last copy and when it was taken.

**The hard part: one match, two clubs.** A match between two member clubs exists twice today, once in each database, and
could be scored twice with different results. The hub therefore owns shared fixtures: it publishes the fixture to both
clubs under one shared id, one club scores (home by default, can be handed over), and the other sees that result
read-only. Either club can dispute a result; the hub admin decides.

**Not in the first version:** one player identity across clubs, transfers, and combined career statistics.

---

## Checkpoints

Every checkpoint is its own PR, passes the full test suite, and can be the last one done for a while.
Size is relative: S, M, L.

### Stage 1: Modules

| # | Checkpoint | Delivers | Needs | Size | Status |
|---|---|---|---|---|---|
| 1.1 | Registry and menus | `lib/modules.ts`, dependencies, menus/pages driven by it, for the four switches that exist. Fixes "Shop" showing in the menu when off | – | M | Done (`feat/modules`); rule 2 (dependencies) moves to 1.4, where the first one appears |
| 1.2 | Memberships apart from Shop | `memberships` key; checkout checks each item's module | 1.1 | M | Done (`feat/memberships-module`) |
| 1.3 | Media and Team management switches | Two new keys | 1.1 | S | Done (`feat/media-team-modules`) |
| 1.4 | Matches and Scoring switches | Two new keys; a home page that works with neither; entering a result by hand when Scoring is off | 1.1 | L | Done (`feat/matches-scoring-modules`) |
| 1.5 | Bundles and operator tooling | Presets in the client manifest; a command to change a client's modules, dry run first | 1.1 | S | Done (`feat/module-bundles`) |

**Sellable after Stage 1:** store only, scoring only, or any mix.

### Stage 2: Teams

| # | Checkpoint | Delivers | Needs | Size | Status |
|---|---|---|---|---|---|
| 2.1 | Teams and data move | Tables, `matches.team_id`, existing matches linked, review and merge screen, team on the fixture form | – | L | Done (`feat/teams`) |
| 2.2 | Squads and selection | Squads per season; juniors can play up; availability requests to chosen teams | 2.1 | M | Done |
| 2.3 | Team pages and stats | Public team page; team filter on fixtures, results, stats and calendar feed | 2.1 | M | Done |
| 2.4 | Team coaches | Coaches limited to their own teams, and to their own players' private details (optional) | 2.1 | L | Done |

**Sellable after 2.3:** schools, and clubs with several sides.

### Stage 3: Schools

| # | Checkpoint | Delivers | Needs | Size | Status |
|---|---|---|---|---|---|
| 3.1 | School wording | Client type `club` or `school`; "school", "learner", "staff" instead of club terms | 1.1 | S | Done |
| 3.2 | Fixture day | Enter one Saturday against one school for many teams at once | 2.1 | M | Done |
| 3.3 | Learner import | Load learners and squads from a spreadsheet, with guardian consent tracked | 2.2 | M | Done |

3.2 and 3.3 were built before a real school confirmed them: check them with the first school client.

### Stage 4: Regions (only with an interested region)

| # | Checkpoint | Delivers | Needs | Size | Status |
|---|---|---|---|---|---|
| 4.1 | Club feed | Read-only public feed, key per hub, privacy tests | 2.1 | M | Open |
| 4.2 | Hub: view | Hub deployment, member clubs, combined fixtures and results | 4.1 | L | Open |
| 4.3 | League tables and rankings | Points rules, net run rate, leading players | 4.2 | M | Open |
| 4.4 | Shared fixtures | Hub-owned fixtures, one scorer, disputes | 4.2 | L | Open |

**Sellable after 4.3** as a results portal; 4.4 makes it a league manager.

### Any time after 1.1

The open P4 features, each with its own switch: volunteer rosters (P4-10), attendance (P4-9), nets booking (P4-11),
sponsors (P4-12), documents (P4-13). League export (P4-14) is worth skipping for clients who will join a hub.

### Recommended order

Done: Stages 1, 2 and 3. Next: whichever P4 feature (above) the next client needs, or Stage 4 with an interested
region. Built outside the roadmap: light and dark mode (`2026-12-18-light-dark-theme-design.md`).

Original order: 1.1 → 1.2 → 1.3 → 1.5 → 2.1 → 2.2 → 2.3, then whichever the next client needs. Do 1.4 earlier if the first client is
store-only. Adding teams gets harder with every client's data, so 2.1 should not wait long.

## How each checkpoint is proven

- Every module is tested on and off: menu, page, database write, scheduled job.
- The full suite runs with everything on; a short smoke run covers each bundle.
- Data moves are rehearsed on a copy with a played season, comparing match counts and statistics before and after.
- 4.1 has a test that fails if any field outside an approved list appears in the feed.

## Decisions for the owner

| # | Question | Answer |
|---|---|---|
| 1 | Can juniors be picked for senior teams? | **Decided:** yes, with a note shown to the coach |
| 2 | Are friendlies (no competition) allowed? | **Decided:** yes |
| 3 | Can a client's admin switch off a module they pay for? | Not at first; operator only (proposed) |
| 4 | Bundle names and contents | **Decided** in 1.5: as in the table above (`BUNDLES`, `scripts/lib/modules.mjs`) |
| 5 | What does one more client cost to host? | Work out before pricing regions: each club has its own database and site |
