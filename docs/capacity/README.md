# Capacity reports

`npm run loadtest` answers the question a new club asks: how many matches can be scored at the same time, and how
many people can watch each one live, before the site stops being responsive? Design:
`docs/superpowers/specs/2026-12-19-load-test-design.md`.

## Running it

```bash
LOADTEST_CONFIRM=<project ref> npm run loadtest -- \
  --target https://<club site> --ref <project ref> --plan <free|pro|…> --compute <nano|micro|…>
```

- `LOADTEST_CONFIRM` must equal `--ref`: nothing runs against a club by accident. The script checks that the site
  really uses that Supabase project before it writes anything.
- Keys come from `npx supabase projects api-keys` (you must be logged in to the Supabase CLI) and stay in memory.
- It creates a `Load test …` team, opponent, 11 players and one throwaway scorer account per match, scores
  friendlies in the club's current season, and deletes all of it at the end, also after Ctrl-C. While it runs the
  test matches are visible on the site's `/matches` and its players in that season's stats.
- After a crash: `npm run loadtest -- --target <site> --ref <ref> --cleanup`. Only one run per club at a time.
- A full default run (1, 2, 4 and 8 matches, 3-minute steps) takes about an hour. `--matches 1,4` or
  `--step-minutes 2` shortens it. Very large viewer counts need `ulimit -n` raised (the script says by how much).

## Reading a report

The answer table gives, for each number of matches, the most viewers per match that stayed **good**:

- a ball reaches 95 % of viewers within 3 seconds;
- the scorer's save takes at most 1 second plus this machine's own round trip (95th percentile);
- no ball fails to save after one retry;
- at most 1 % of live events or reads fail, and no viewer is refused a live connection.

"Limited by the test machine" means the laptop running the test ran out of breath first: that is not the site's
limit; rerun from a stronger machine.

## Which number to quote

Capacity is per club (each has its own Supabase project and Vercel app) and depends on the Supabase plan: the
Free plan allows far fewer live connections and messages per second than Pro. Quote a number measured on the plan
the club will be on.
