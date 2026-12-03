# Demo Script — Riverside Cricket Club

A 15–20 minute walkthrough of a demo deployment (see DEPLOYMENT.md §3). The data resets every night to the same
starting point: 14 players (2 juniors), one completed T20 against Northfield CC scored ball by ball, an upcoming
fixture against Hillcrest CC with an open availability window, and two shop products.

Logins (password `Password123!`, also shown in the demo banner): `admin@local.test`, `coach@local.test`,
`scorer@local.test`, `player@local.test`, `guardian@local.test`, `shop@local.test`.

---

## 1. Results and the public site (3 min) — no login

- `/results` → open the completed match: full scorecard, fall of wickets, extras.
- `/stats` → batting and bowling tables → click a player for their profile.
- `/squad` — juniors appear as first name + initial (a club setting).
- "Supporters see all of this without an account."

## 2. Availability and selection (4 min) — `coach@local.test`

- `/admin/availability` → open "Next fixture availability" for the Hillcrest CC fixture.
- In a second browser as `player@local.test`: `/dashboard` → respond Available.
- Back as coach: `/admin/matches/<fixture>/select` → pick the XI → **Announce**.
- As the player: the notification bell lights up → confirm the place on `/selection/<match>`.

## 3. Live scoring (5 min) — `scorer@local.test`

- `/admin/matches` → the Hillcrest CC fixture → **Score**: the announced XI is pre-filled; enter the opposition,
  captain/keeper, toss and openers.
- Score a few balls: runs, a four, a wide, a wicket (the new-batter prompt follows).
- Open `/live` or `/matches/<id>` on a phone: the scorecard updates in real time.
- Mention: works offline (balls queue and sync), one scorer at a time with handover, undo and ball corrections.

## 4. Club admin (3 min) — `admin@local.test`

- `/admin/setup` — the new-club checklist, driven by what is actually set up.
- `/admin/settings` — change the club name or primary colour and save: the whole site rebrands.
  The **Plan** section lists the features this club has.
- `/admin/users` — roles are capabilities (admin, coach, scorer, shop). Invites are turned off on the demo.

## 5. Shop and membership (2 min) — `player@local.test`, then `shop@local.test`

- `/shop` → order the senior membership; the order page shows the club's EFT details.
- As shop: `/admin/orders` → mark it paid → the membership becomes active.

---

## Closing

> "Availability collected, XI selected, match scored ball by ball, results and stats visible immediately — on any
> device, in the club's own colours."
