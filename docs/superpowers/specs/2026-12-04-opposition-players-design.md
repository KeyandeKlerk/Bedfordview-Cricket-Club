# Opposition player lists — design

Date: 2026-12-04 · Status: approved 2026-12-04; built (migrations `20261204001300`, `001400`)

## Intent

Today the scorer types the opposition XI as free text every match (`components/scorer/SetupOppXi.tsx`), and each
name lives only on that match's `match_players` row (`display_name`, `player_id` null). The same person in two
matches is two unrelated rows.

The club wants a **lasting list of players per opponent club**: when we play a club again, the scorer picks returning
players from that club's list and types only the new ones. Each opposition player then has one identity across
matches, so **staff-only** stats for them can be built later.

## Goals

- One list of players per opponent (`opponents` row); entries reused across matches.
- Scorer setup: pick returning players from the list, add new names; new names join the list automatically.
- Every opposition `match_players` row points at its list entry.
- Admins can rename and remove list entries on `/admin/opponents`.
- Works offline at the ground, like the rest of scorer setup.

## Non-goals (this piece of work)

- Any stats, analytics or profile pages for opposition players (staff-only stats come later, on top of this).
- Merging duplicate entries (later, when stats make it matter).
- Showing the list anywhere public, or to members.

## Anti-goals

- Public scorecards must not change: they keep showing the name as entered for that match.
- No opposition person ever appears in `players`, the squad, memberships, junior display or player privacy flows.
- Scoring must not get slower or less reliable: setup still goes through one `start_match` / `amend_match_setup` call,
  and the offline queue and lock behaviour are untouched.

## Approaches considered

- **A. A table of opposition players per opponent (chosen).** New table; `match_players` gets a reference to it and
  keeps its `display_name` copy. The server matches a typed name to an existing entry (case-insensitive) or adds it.
  Gives a real identity per person, which later stats need.
- **B. Derive the list from past `match_players` names.** No new table, but a person is only a string: a typo or
  "J Smith" vs "John Smith" splits them, and later stats inherit that. Works against the reason for the feature.
- **C. Opposition rows in `players` with a flag.** Mixes them into squad, membership, junior display and privacy
  (RLS) logic. Ruled out.

## Design

### Data (one migration, `supabase/migrations/2026120400…_opposition_players.sql`)

`public.opposition_players`:
- `id uuid pk`, `opponent_id uuid not null references opponents on delete restrict` (indexed),
  `name text not null` (trimmed, 1–100 chars), `archived_at timestamptz` (removed from the picker, history kept),
  `created_by uuid`, `created_at`, `updated_at` (`private.set_updated_at`).
- Unique on `(opponent_id, lower(btrim(name)))` among non-archived rows, so "john smith" and "John Smith " are one entry.
  A name typed at setup that matches only an archived entry un-archives that entry rather than creating a twin.
- `first_match_id uuid references matches on delete set null`: the match whose setup created the entry (null for
  admin-created rows); used only for the amend clean-up below.
- RLS: **select** for `scorer`, `coach`, `admin` only (`private.has_capability`); no anon grant. Rename goes through
  the admin RPC `rename_opposition_player` (below); archive/un-archive is a column-granted update of `archived_at`
  for `admin` only, with `club_writable()`. No direct insert/delete
  from clients: entries are created inside `write_xi` (below); deleting is archiving.
- Audited like every other table (`audit` trigger registration as in `…000900_audit`).

`public.match_players.opposition_player_id uuid references opposition_players on delete restrict` (indexed), null for
club players. Check: set only when `player_id is null`. `display_name` stays as the per-match name (public
scorecards and `public_match_players` keep using it; no change to those views).

No backfill: no club has older matches. Existing opposition rows (if any) keep `opposition_player_id` null. The local
seed scores its match through the real RPCs, so its opposition players land in the list through `write_xi`.

### Writing the XI (`private.write_xi`, used by `start_match` and `amend_match_setup`)

Opposition entries accept either:
- `{"opposition_player_id": "<uuid>", ...}`: must belong to this match's opponent and not be archived
  (`INVALID_INPUT` otherwise); `display_name` is copied from the entry's current name; or
- `{"name": "<text>", ...}` (today's shape, unchanged): matched case-insensitively against the opponent's
  non-archived entries; reused if found, otherwise a new entry is created. Either way `opposition_player_id` is set.

The same entry twice in one XI is `INVALID_INPUT` (add a partial unique index on
`(match_id, opposition_player_id)` like the existing one for `player_id`). Everything else about `write_xi`
(xi size, short side, captain/keeper, batting order) is unchanged. Old clients that send only names keep working.

*Decisions after review (author's calls):*
- **Stale list on the device.** The client always sends both `opposition_player_id` and `name` for a picked player. If
  the id is unknown, archived, or belongs to another opponent, the server falls back to matching/creating by `name`
  instead of failing. Setup at the ground must never be blocked by an admin's tidy-up. A wrong-opponent id is
  therefore not an error; the pgTAP case checks the fallback.
- **Amend leaves no orphans.** When `amend_match_setup` rewrites the opposition XI, entries with
  `first_match_id = this match` that no `match_players` row references any more are deleted (a typo fixed before the
  first ball leaves nothing behind). Abandoned matches keep their entries: those people did play.
- **Opponent change.** A trigger on `matches` refuses an `opponent_id` change (`INVALID_INPUT`) while the match has
  opposition `match_players` rows (fixture edits are already limited to upcoming matches; this closes the gap
  between `start_match` and an edit).
- **Offline.** Unchanged from today: the picker renders and drafts persist offline; `start_match` itself still needs a
  connection, as it does now.

### Scorer setup (`SetupOppXi`)

- The scorer page (`app/admin/matches/[id]/score/page.tsx`) loads the opponent's non-archived list (new
  `listOppositionPlayers(db, opponentId)` in `lib/db/cricket.ts`) and passes it as a prop. Because the offline shell
  caches the rendered scorer page, the list is available offline wherever setup already is; no new offline store.
- Screen: the opponent's list as tick-boxes (search box when the list is long), most-recently-played first
  (last `match_date` across their `match_players` rows, any match status; never-played entries last, by name), with the
  ticked count against `xi_size`; below it, "+ New player" rows for names not on the list. Short side checkbox stays.
- Typing a new name that matches a list entry (case-insensitive) ticks that entry instead of adding a duplicate.
  Builder's call on a light "did you mean" for close-but-not-equal names; not required.
- Order: ticked players in tick order, then new names; the batting order stays as today (set by position in this
  list; captain/keeper on the next step).
- Drafts carry `opposition_player_id` (when picked) and the name; `scorerIo` sends
  `{opposition_player_id}` or `{name}` accordingly. Re-entering setup restores ticks and new names.
- First match against an opponent: the list is empty and the screen behaves like today (11 name boxes).

### Admin (`/admin/opponents`)

Per opponent, a "Players (n)" view: rename an entry, remove (archive) it, see how many matches each played.
Last-played and matches-played are computed in `lib/db` from `match_players` + `matches` (both already readable by
signed-in users); no new view. A rename that collides with another active entry for the same opponent is refused with
a clear message ("There is already a player called … on this list"), via a new `DbErrorCode` `DUPLICATE_NAME` raised
from a small admin RPC `rename_opposition_player` (merging stays out of scope). Admin
only (the section already is). Renaming changes the name the picker shows; past scorecards keep their per-match name.

### Types and docs

`npm run db:types`; `CLAUDE.md` (tables list, migrations list, scorer setup notes).

## Tests

- pgTAP: RLS (scorer/coach/admin read; player/anon cannot; only admin renames/archives; nobody inserts directly);
  `write_xi` with ids, with names (reuse vs create, case-insensitive), wrong-opponent / archived id falls back to the
  name, archived name un-archives, duplicate in one XI, `amend_match_setup` re-write removes its own orphans; opponent
  change refused once linked; rename collision; the seeded match's opposition players are on the seeded opponent's list.
- Unit (`dom`): `SetupOppXi` pick + new names, typed name matching an entry, re-entry, short side.
- E2E: score a fresh match against the seeded opponent, then a second one picking the same players from the list;
  scorer setup offline still renders the list (extend the existing offline spec).

## Left to the builder

Exact component layout within the existing scorer setup styling (must still fit 320×568 per
`scorer-screens-fit.spec.ts`), index names, the "did you mean" nicety, and whether archived names block re-use.
