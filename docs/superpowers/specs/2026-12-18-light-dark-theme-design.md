# Light and dark mode

Status: **built** (`feat/theme-toggle`, PR #54).

## Why

The app had one look: dark navy. Outdoors, in sunlight at the ground, a light screen is easier to read, and some people
simply prefer it. Every colour was written straight into components, so the app could not change its look.

## Goals

- A light theme alongside the original dark one, everywhere: public pages, dashboard, admin and the scorer.
- The device's own setting decides until someone chooses; a choice is remembered on that device.
- The page arrives in the right theme (no flash of the wrong one), including pages the scorer opens offline.
- The client's own colour (`club_settings` brand colour) stays readable on both.

## Non-goals

- More than two themes, or per-club theme designs. The brand colour is the only per-client colour.
- Storing the choice on the account. It belongs to the device (a scorer's tablet in the sun, a phone at night).

## Design

**Colours are settings.** Every colour is a channel triple (`--c-red: 239 68 68`) in the THEMES blocks at the top of
`app/globals.css`, used as `rgb(var(--c-red))` or `rgb(var(--c-red) / 0.2)`, or through aliases (`--text`, `--muted`,
`--surface`, `--border`, …). Components never contain a hex or rgba colour. Exceptions: white text on a solid accent
(`#fff`), Open Graph images, and the field graphics (wagon wheel, pitch map), which stay a dark tile in both themes.
`.always-dark` keeps a region dark (the photo viewer).

**Three blocks, one light palette.** `:root` is dark (the original design). `:root[data-theme="light"]` is light when
chosen; the same light values sit in `@media (prefers-color-scheme: light)` for `:root` with no `data-theme`, so the
device decides until a choice exists. A test checks the two light blocks are identical.

**Faint text.** Muted text is drawn with an alpha. What is faint but readable on navy is unreadable on white, so
`--c-ink-soft` alphas are written `calc(a * var(--ink-k))` with `--ink-k` 1 on dark and 2.6 on light.

**The choice.** `lib/theme.ts`: a `theme` cookie (`light` | `dark`, one year, `SameSite=Lax`, `Secure` on https).
The root layout reads it and renders `data-theme` on `<html>`, so the server sends the right theme; no cookie means
no attribute and the media query decides. `chooseTheme` sets the cookie and applies the theme at once, and updates the
`theme-color` meta (browser bar) to match `--bg`.

**The toggle.** `components/layout/ThemeToggle` (icon, optional label) in the menu and in the scorer's Match options.
It follows changes made elsewhere on the page and the device setting while nothing is chosen
(`useSyncExternalStore` over a `MutationObserver` and `matchMedia`); it renders nothing theme-specific on the server.

**Offline and other tabs.** `ThemeSync` (root layout) re-applies the saved cookie on mount and on `visibilitychange`:
a scorer page served from the offline cache was rendered before the choice, and other open tabs catch up when shown.

**Brand colour.** The client's colour is `--brand`. On light it is darkened by `readableOnLight` (`lib/club-colour.ts`)
until it reaches 4.5:1 contrast on the light background; a dark brand colour is kept as it is.

## Testing

`lib/__tests__/theme.test.ts`: both light blocks match and cover every colour; text colours meet contrast on the light
background and on white; every `var(--c-…)` used in the code exists; a pale brand colour is darkened and a dark one
kept; only `light` and `dark` parse. The e2e suite sets no theme cookie and Playwright emulates a light device,
so it runs in light.

## Rules for new work

Use a theme variable or alias for every colour. A new colour is added to all three THEMES blocks. Check the screen in
both themes.
