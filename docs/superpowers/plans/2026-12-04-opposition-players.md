# Opposition Player Lists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep a lasting list of players per opponent club; the scorer picks returning opposition players from it and only types new ones.

**Architecture:** New table `public.opposition_players` (per `opponents` row) and `match_players.opposition_player_id`. `private.write_xi` resolves each opposition entry (id, else name) to a list entry, creating one when new, and copies the entry's name into `match_players.display_name`, so public scorecards are untouched. The scorer page passes the opponent's list to `SetupOppXi` as a prop (the offline shell caches the page, so it works offline). Admins rename/remove entries on `/admin/opponents`.

**Tech Stack:** Supabase Postgres (migrations, RLS, pgTAP), Next.js 16 App Router, React 19, TypeScript, vitest (unit/dom/integration), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-opposition-players-design.md`

## Global Constraints

- Opposition list is readable by `scorer`, `coach`, `admin` only; never anon, never members, never in a public view.
- Public scorecards keep `match_players.display_name`; `public_match_players` and stats views are not changed.
- No opposition person in `players`. No stats work.
- Names are trimmed, 1–100 characters; equality is `lower(btrim(name))` within one opponent.
- Setup must never be blocked by a stale list: an unknown / archived / other-opponent id falls back to the name.
- Errors are `P0001` with the code as message (`private.raise_error`); all user copy lives in `lib/db/errors.ts`.
- Lists via `lib/db` only, paginated with `.range()`; no `select('*')` for anon (not relevant: no anon access).
- Scorer setup screens must still fit 320×568 (`tests/e2e/scorer/scorer-screens-fit.spec.ts`).
- Migrations are CLI-managed; regenerate `lib/database.types.ts` with `npm run db:types` after schema changes.
- Gates per task: `npx tsc --noEmit`, `npm run lint`, relevant tests. pgTAP: `npm run db:test && npm run db:reset`.

## Review Focus

1. Same person typed twice in one XI ("John Smith", "john smith ") → one entry, so the XI is refused with `INVALID_INPUT` ("lists a player more than once"), not a crash. Test in Task 2.
2. Scorer re-enters setup (back from captain/keeper) after ticking list players and typing new ones → ticks and new names restored, no duplicates. Test in Task 4.
3. A new name typed that equals a list entry (case/space differences) → the entry is ticked, no new row sent. Test in Task 4.
4. Amend before the first ball replaces a typo'd new name → the typo entry disappears from the list; an entry also used in another match survives. Test in Task 2.
5. Admin removes a player the scorer's cached page still offers → `start_match` succeeds by name and the entry is un-archived. Test in Task 2.

---

### Task 1: Table, permissions and rename RPC

**Files:**
- Create: `supabase/migrations/20261204001300_opposition_players.sql`
- Create: `supabase/tests/database/270_opposition_players.test.sql`
- Modify: `lib/db/errors.ts` (add `DUPLICATE_NAME`), `lib/db/__tests__/errors.test.ts` if it enumerates codes
- Modify: `lib/database.types.ts` (generated)

**Interfaces:**
- Produces: table `public.opposition_players(id uuid pk default gen_random_uuid(), opponent_id uuid not null → opponents on delete restrict, name text not null check (length(btrim(name)) between 1 and 100), archived_at timestamptz, first_match_id uuid → matches on delete set null, created_by uuid default auth.uid(), created_at, updated_at)`; partial unique index `opposition_players_active_name` on `(opponent_id, lower(btrim(name))) where archived_at is null`; index on `opponent_id` and `first_match_id`.
- Produces: `public.match_players.opposition_player_id uuid references opposition_players on delete restrict` + index + check `opposition_player_id is null or player_id is null` + partial unique index `(match_id, opposition_player_id) where opposition_player_id is not null`.
- Produces: `public.rename_opposition_player(opposition_player_id uuid, name text) returns void` (invoker wrapper over `private.rename_opposition_player_impl`, definer; pattern: `set_match_free_hit` in `20261204001000_competition_free_hit.sql`). Admin only (`FORBIDDEN`), `club_writable` (`CLUB_SUSPENDED`), unknown id `NOT_FOUND`, bad length `INVALID_INPUT`, another active entry of the same opponent with that name → `DUPLICATE_NAME`.
- Produces: RLS `select` for `has_capability('scorer') or ('coach') or ('admin')`; `grant update (archived_at)` to authenticated with an admin + `club_writable()` update policy; no insert/delete grants to clients. `private.set_updated_at` trigger; `private.attach_audit('public.opposition_players')`.
- Produces: `DbErrorCode` `'DUPLICATE_NAME'`, message `'There is already a player with that name on this list.'`

- [ ] **Step 1: Write failing pgTAP tests** in `270_opposition_players.test.sql` (begin/plan/finish/rollback; personas via `tests.make_persona`, fixtures via `tests.seed_upcoming_match`, as in `260_competition_free_hit.test.sql`):
  `has_table opposition_players`; `scorer_reads_list`, `coach_reads_list`, `admin_reads_list` (count = 1 after a service-role insert); `player_cannot_read_list` (count 0), `anon_cannot_read_list` (`42501`); `scorer_cannot_insert_directly` (`42501`); `coach_cannot_archive` (0 rows affected); `admin_archives` (lives_ok, `archived_at` not null); `active_name_unique_case_insensitive` (insert ' john smith' next to 'John Smith' throws `23505`); `archived_twin_allowed`; `rename_by_admin`; `rename_collision_duplicate_name` (throws `P0001` `DUPLICATE_NAME`); `rename_by_coach_forbidden`; `rename_suspended_club` (`CLUB_SUSPENDED`); `match_players_opp_ref_only_for_opposition` (check violation `23514`).
- [ ] **Step 2: Run** `npm run db:test` — Expected: 270 fails (no table).
- [ ] **Step 3: Write the migration** per Interfaces.
- [ ] **Step 4: Run** `npm run db:test` — Expected: `Result: PASS`. Then `npm run db:reset && npm run db:lint && npm run db:types`.
- [ ] **Step 5: Add `DUPLICATE_NAME`** to `DB_ERROR_CODES` and `MESSAGES`; `npx vitest run lib/db` passes; `npx tsc --noEmit`.
- [ ] **Step 6: Commit** `feat(db): opposition player lists per opponent`

### Task 2: `write_xi` links opposition players; amend clean-up; opponent lock

**Files:**
- Create: `supabase/migrations/20261204001400_opposition_xi.sql`
- Modify: `supabase/tests/database/270_opposition_players.test.sql` (add cases)

**Interfaces:**
- Consumes: Task 1 table/columns.
- Produces: `private.write_xi(match_id, side, xi, xi_size, ours)` — `create or replace` from its latest definition in `20261204000600_cricket_minors.sql` (copy, then change only the opposition branch). Opposition entries now accept optional `opposition_player_id` (string uuid) alongside `name`; at least one of them must be present and `name`, when given, 1–100 chars.
- Resolution per opposition entry, using `matches.opponent_id` of `write_xi.match_id`:
  1. `opposition_player_id` given, exists, same opponent, not archived → that entry.
  2. else, `name` given: active entry with `lower(btrim(name))` equal → it; else an archived one → set `archived_at = null`, use it; else insert `(opponent_id, btrim(name), first_match_id = match_id)`.
  3. else (`id` unusable and no `name`) → `INVALID_INPUT` (`'<side>_xi: unknown opposition player.'`).
  Insert `match_players` with `opposition_player_id` = resolved id and `display_name` = the entry's `name`. Existing `unique_violation` handler covers a repeated entry.
- After inserting the opposition side: `delete from public.opposition_players op where op.first_match_id = write_xi.match_id and not exists (select 1 from public.match_players mp where mp.opposition_player_id = op.id)` (amend deletes and rewrites the XI, so typo'd entries vanish).
- Produces: trigger `matches_opponent_locked` (before update of `opponent_id` on `public.matches`): when changed and the match has a `match_players` row with `opposition_player_id is not null` → `INVALID_INPUT` (`'The opponent cannot change once the opposition XI is entered.'`).

- [ ] **Step 1: Add failing pgTAP cases** (as scorer holding the lock, via `start_match` / `amend_match_setup` like existing scoring tests): `names_create_entries` (2 new entries, `first_match_id` = match); `second_match_reuses_by_name_case_insensitive` (' JOHN smith' → same id, `display_name` = 'John Smith'); `id_links_entry`; `other_opponent_id_falls_back_to_name`; `archived_id_falls_back_and_unarchives`; `unknown_id_without_name_invalid`; `same_person_twice_invalid` ('John Smith' + 'john smith ' → `INVALID_INPUT`); `amend_removes_own_orphans` (typo entry gone after amend); `amend_keeps_entry_used_elsewhere`; `opponent_change_refused_once_linked`; `opponent_change_allowed_before_xi`; `club_side_unchanged` (club entries still `player_id` only).
- [ ] **Step 2: Run** `npm run db:test` — Expected: new cases fail.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** `npm run db:test` — Expected: `Result: PASS` (all files, including existing scoring tests). `npm run db:reset && npm run db:lint && npm run db:types` (no drift beyond Task 1).
- [ ] **Step 5: Check the seed:** `npx supabase db query --read-only "select count(*) from public.opposition_players"` on the local stack > 0 (seeded match scored through `start_match`).
- [ ] **Step 6: Commit** `feat(db): link opposition XIs to the opponent's player list`

### Task 3: Data layer

**Files:**
- Modify: `lib/db/cricket.ts`
- Modify: `tests/integration/cricket.test.ts`

**Interfaces:**
- Produces: `export type OppositionPlayerOption = { id: string; name: string; lastPlayed: string | null; matches: number }`
- Produces: `listOppositionPlayers(db: Db, opponentId: string, opts?: { includeArchived?: boolean }): Promise<(OppositionPlayerOption & { archived: boolean })[]>` — entries of the opponent (archived excluded unless asked), plus `lastPlayed` (max `matches.match_date`) and `matches` (count) from `match_players` joined to `matches`; sorted `lastPlayed` desc nulls last, then name. Uses `.range()` (`PAGE_SIZE` cap 500 for both queries).
- Produces: `renameOppositionPlayer(db: Db, id: string, name: string): Promise<void>` (RPC), `setOppositionPlayerArchived(db: Db, id: string, archived: boolean): Promise<void>` (column update; `firstRow` to detect 0 rows → `NOT_FOUND`).
- Produces: `ScorerMatchPlayer` / `SCORER_PLAYER_COLUMNS` in `lib/db/scoring.ts` include `opposition_player_id`.

- [ ] **Step 1: Failing integration tests** (`signInAs` scorer/admin/player): `lists seeded opponent players for scorer, newest first`; `player persona gets an empty list`; `admin renames; duplicate rename → DbError DUPLICATE_NAME`; `admin archives then list omits it; includeArchived shows it`.
- [ ] **Step 2: Run** `npm run db:reset && npx vitest run --config vitest.integration.config.ts tests/integration/cricket.test.ts` — Expected: FAIL (functions missing).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Re-run** — Expected: PASS. `npx tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(lib/db): opposition player list reads and admin edits`

### Task 4: Scorer setup picks from the list

**Files:**
- Modify: `lib/cricket/types.ts` (`MatchPlayer.opposition_player_id?: string | null`)
- Modify: `components/scorer/scorerIo.ts` (`toScorerPlayer`, `xiFor`, `XiEntry`)
- Modify: `components/scorer/SetupOppXi.tsx`, `components/scorer/ScorerShell.tsx` (props + setup_opp_xi phase), `app/admin/matches/[id]/score/page.tsx`
- Create: `components/scorer/__tests__/SetupOppXi.test.tsx`
- Modify: `components/scorer/__tests__/ScorerShell.io.test.tsx` (payload)

**Interfaces:**
- Consumes: `listOppositionPlayers`, `OppositionPlayerOption` (Task 3).
- Produces: ScorerShell prop `oppositionList: OppositionPlayerOption[]` (page loads it for `match.opponent_id`; `.catch(() => [])`); it rides in the server-rendered page, so the offline shell has it. Snapshot unchanged.
- Produces: `SetupOppXi` props: replace `initialNames?: string[]` with `initialPicks?: { opposition_player_id: string | null; name: string }[]` and add `list: OppositionPlayerOption[]`. Drafts set `opposition_player_id` (picked) or null (new) and `opposition_name`.
- Produces: `xiFor` opposition entries `{ name, opposition_player_id? }` — always send `name`; add `opposition_player_id` when set. `toScorerPlayer` copies `opposition_player_id`.
- UI rules: list as checkboxes labelled with the player name (search input `placeholder="Search opposition..."` when list > 15); "New players" rows with placeholders `Player 1`, `Player 2`… (numbered among new rows) and `+ Add player`; with an empty list start with `xiSize` blank rows (today's screen), else one blank row. On confirm, a new name equal (`trim().toLowerCase()`) to a list entry ticks that entry instead; then the count rule is today's (exactly `xiSize`, or 2..`xiSize` when short side). Order: ticked (tick order) then new names → `batting_position` 1..n. Confirm button text unchanged: `Confirm (n/xi) →`.

- [ ] **Step 1: Failing dom tests** (`SetupOppXi.test.tsx`): `empty list shows xiSize name boxes like before`; `ticks list players and adds a new name → drafts carry ids/null in order`; `typed name matching a list entry ticks it instead (Review Focus 3)`; `initialPicks restores ticks and new names (Review Focus 2)`; `short side allows 2..xi`. In `ScorerShell.io.test.tsx`: `start_match payload sends name and opposition_player_id for picked players`.
- [ ] **Step 2: Run** `npx vitest run components/scorer` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** types → scorerIo → SetupOppXi → ScorerShell (`initialPicks` from `oppPlayers`; keep captain/keeper carry-over matched by `opposition_player_id ?? opposition_name`) → page.
- [ ] **Step 4: Run** `npx vitest run` (all unit+dom) — Expected: PASS. `npx tsc --noEmit && npm run lint`.
- [ ] **Step 5: Commit** `feat(scorer): pick the opposition XI from the opponent's player list`

### Task 5: Admin list on `/admin/opponents`

**Files:**
- Modify: `app/admin/opponents/page.tsx` (or a new client component `app/admin/opponents/OppositionPlayers.tsx` if the page grows past ~250 lines)
- Create: `tests/e2e/admin/opposition-players.spec.ts`

**Interfaces:**
- Consumes: `listOppositionPlayers(..., { includeArchived: true })`, `renameOppositionPlayer`, `setOppositionPlayerArchived`, `userMessage`.
- UI: per opponent a `Players (n)` toggle (n = active entries) opening a table: name (inline rename), matches, last played, `Remove` (`useConfirm`, archives) / `Restore` for archived (shown dimmed under "Removed"). Write controls disabled with `READ_ONLY_HINT` when `readOnly`. Errors via `userMessage(code)`.

- [ ] **Step 1: Failing e2e** (admin persona; fixture: a fresh opponent + match scored via `tests/e2e/helpers/cricket.ts` so seeded rows are untouched): `admin sees the opponent's players, renames one, a duplicate rename shows the DUPLICATE_NAME message, removes and restores one`.
- [ ] **Step 2: Run** `npx playwright test tests/e2e/admin/opposition-players.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Re-run** — Expected: PASS. `npm run lint`.
- [ ] **Step 5: Commit** `feat(admin): manage each opponent's player list`

### Task 6: E2E journeys, helper, docs

**Files:**
- Modify: `tests/e2e/helpers/scorer-ui.ts` (`setUpTwoASide`)
- Create: `tests/e2e/scorer/opposition-list.spec.ts`
- Modify: `tests/e2e/scorer/offline-reopen.spec.ts` (list shows offline), `CLAUDE.md`

**Interfaces:**
- `setUpTwoASide`: for each away name, tick `label` with that name if present, else fill the first empty `Player N` box (click `+ Add player` when none). Other specs keep passing although the seeded opponent now has a list.

- [ ] **Step 1: Failing e2e** `opposition-list.spec.ts`: score setup of a fresh match against a fresh opponent typing two names; start a second match against the same opponent → both names appear as checkboxes, ticking them reaches captain/keeper and `start_match` succeeds; the server rows share `opposition_player_id` across both matches (check via `tests/e2e/helpers/db.ts` service client).
- [ ] **Step 2: Run** it — Expected: FAIL until the helper/UI agree.
- [ ] **Step 3: Update helper, offline-reopen assertion (list checkbox visible while offline), CLAUDE.md** (tables list: `opposition_players`; migrations list: `001300_opposition_players`, `001400_opposition_xi`; Scorer Shell setup note; RPC list: `rename_opposition_player`).
- [ ] **Step 4: Run full gates:** `npx tsc --noEmit && npm run lint && npx vitest run && npm run db:reset && npm run test:integration && npm run db:reset && npx playwright test` — Expected: all pass (including `scorer-screens-fit.spec.ts`).
- [ ] **Step 5: Commit** `test(e2e): opposition list journeys; docs`
