# Bundles and Operator Tooling (checkpoint 1.5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Name a bundle in a client's manifest instead of listing every module, and change a live client's modules with one command that shows the difference first.

**Architecture:** `scripts/lib/modules.mjs` holds the bundles and turns a manifest's `entitlements` into the full on/off map. `scripts/set-modules.mjs` reads the live client through the Supabase management API (as provisioning does), prints the changes, and writes only with `--apply` and the client's slug confirmed. The manifest stays the record of what a client has.

**Tech Stack:** Node scripts, Vitest with fake HTTP.

**Spec:** `docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md` (Part A, Bundles; checkpoint 1.5)

## Global Constraints

- Bundles fill in the switches; explicit `features` in the manifest win over the bundle.
- Without a bundle, every module must be stated.
- Dry run by default; `--apply` needs `PROVISION_CONFIRM=<slug>`.
- A dry run never writes. Secrets are never printed.
- Matches and Scoring are always on until 1.4, so the Store and Scoring bundles cannot yet remove them.

## Review Focus

- The live client is behind on migrations: the command stops with a clear message and changes nothing.
- A client project that does not exist, or a missing token: a clear message.
- Switching off something in use: the command names it before anything is written.
- Nothing to change: it says so and writes nothing, even with `--apply`.
- A suspended client: its billing status is not touched.

---

### Task 1: Bundles in the manifest

**Files:** Create `scripts/lib/modules.mjs`, `scripts/__tests__/modules.test.ts`. Modify `scripts/lib/provision.mjs`, `fleet/example-club.json`.

**Interfaces:** Produces `BUNDLES: Record<string, string[]>`, `resolveFeatures(entitlements) -> Record<string, boolean>`, `moduleChanges(live, wanted) -> { key, from, to }[]`.

- [ ] Failing tests, implement, commit.

### Task 2: The command

**Files:** Create `scripts/set-modules.mjs`, `setModules(m, { http, env, apply, log })` in `scripts/lib/modules.mjs`. Modify `package.json` (`fleet:modules`), `DEPLOYMENT.md`, `CLAUDE.md`, the roadmap.

- [ ] Failing tests with fake HTTP for every Review Focus line, implement, run the SQL once against a local database, commit.
