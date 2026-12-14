# AGENTS.md

Instructions for coding agents (Claude Code, Codex, and others) working in this repository. A direct instruction from
the user overrides anything here; otherwise these rules are mandatory.

## What this is

`pf2e-infiltrator` is a Foundry VTT module for the Pathfinder Second Edition (`pf2e`) system that runs the GM Core
**Infiltration** subsystem at the table: Infiltration Points, Awareness Points (visible and GM-only), Edge Points (good
and poisoned), obstacles, complications, opportunities and preparation. Players see only the current card; the GM gets
one-click manual control of every count. Automation is deliberately light, and manual control must always work without
it.

Out of scope: other subsystems (chases, research, influence), Starfinder, and languages other than English.

**Targets:** Foundry VTT v14 and pf2e 8.x. Use ApplicationV2 and v14 APIs only; do not add v13 compatibility code.

**Stack:** TypeScript, built with Vite. Vitest for unit tests, ESLint and Prettier for lint and formatting.

## Commands

| Command                                                         | What it does                               |
| --------------------------------------------------------------- | ------------------------------------------ |
| `npm ci`                                                        | Clean install from the lockfile            |
| `npm run build`                                                 | Vite production build into `dist/`         |
| `npm run dev`                                                   | Vite watch build for local Foundry testing |
| `npm run typecheck`                                             | `tsc --noEmit`                             |
| `npm run lint`                                                  | ESLint                                     |
| `npm run format` / `npm run format:check`                       | Prettier write / check (CI uses the check) |
| `npm test`                                                      | Vitest, once, non-interactive              |
| `npm run schema`                                                | Rewrite `schemas/design.schema.json`       |
| `npx vitest run tests/manifest.test.ts -t "uses the module id"` | One test file, one test by name            |

`dist/` is the complete module directory, and static files Foundry reads live in `public/`.

Pin the Node version in `.nvmrc` and keep `package.json` `engines` and CI on the same major. Use `npm ci` for clean
installs, and keep `package-lock.json` changes only when dependencies changed on purpose.

## How work starts

- **Design before code.** New features and design changes go through brainstorming, a written design doc, and an
  implementation plan (the superpowers `brainstorming` and `writing-plans` skills), and the user approves the design
  before any code is written. Design docs and plans live in `docs/` and land through PRs like any other change.
- **Machine-specific context lives outside the repo.** If `AGENTS.local.md` exists at the repo root, read it at the
  start of a task and before running or testing the module in Foundry. It holds this machine's Foundry setup, dev-world
  rules, and pointers to the design brief, and is intentionally untracked. Never copy hostnames, IP addresses, local
  paths, world IDs, or anything from a server `Config/` directory into tracked files, commits, or PRs.

## Git workflow

The goal is a `main` branch that is a simple chain of working features: one squash commit per PR, each one passing the
verification gate.

### Branches

- Never commit to `main` directly, including small docs or config changes. The only exception is the repository's
  initial commit, which cannot go through a PR, and only when the user asks for it.
- Do each task in its own git worktree on a branch named `<type>/<short-kebab-slug>`, cut from an up-to-date `main`, for
  example `feat/edge-point-quick-create` or `fix/ap-floor-after-undo`. `<type>` is one of the commit types below.
- Before creating a worktree, run `git status --short --branch` in the primary checkout. Do not start from an
  unexplained dirty tree: find out what the changes are and ask before moving, stashing, or discarding them.
- One concern per branch and PR. If you find unrelated work along the way, note it for the user instead of folding it
  in.

### Commits

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/):

```
<type>(<optional scope>): <imperative summary, lower case, no trailing period>
```

- Types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Mark breaking changes with `!` after the type or scope and a `BREAKING CHANGE:` footer. A change that alters stored
  document data in a way older versions cannot read is breaking.
- Work-in-progress commits on a task branch are fine; they disappear in the squash. Still write them as conventional
  commits so the branch history stays readable in review.

### Pull requests and merging

- When GitHub is set up, `main` is changed only by **squash-merging** a PR. The **PR title becomes the squash commit
  subject**, so the PR title must itself be a valid conventional commit (type, optional scope, summary). Keep it
  accurate when the scope of a PR changes. Its type also decides whether merging it cuts a release and which version
  part goes up (README, "Releases").
- The PR description states what changed and why, how it was verified (commands run and their results, plus any live
  Foundry check), and anything not verified.
- Push and open a PR only when the user asks. The user reviews and squash-merges; agents never merge, approve, or enable
  auto-merge on a PR.
- Until a GitHub remote exists: finish on a verified task branch and stop. Squash it onto `main` locally only when the
  user says to, as exactly one conventional commit.
- Never force-push to `main`, rewrite its history, delete branches you did not create, or drop stashes without the
  user's OK. After a PR is merged, clean up its worktree and branch.

## Verification gate

Before asking for review, and again on the final branch state, run `typecheck`, `lint`, the Prettier check, `test`, and
`build`, plus `git diff --check`. Read each command's final output and exit code; do not infer success from partial
output or an earlier run. Passing unit tests do not show that the UI works: a change to Foundry-facing code is verified
only after it has run in Foundry. If that was not possible, say so in the PR instead of claiming it works.

## Clean code

The aim is a codebase where a typical change touches few files, because every fact has exactly one home.

- **One source of truth.** Each rule, constant, type, setting, string, and piece of logic is defined once and imported
  everywhere else. Before adding one, search for an existing home and extend it instead of writing a second copy. Code
  that only looks alike but changes for different reasons is not duplication; do not force a shared abstraction on it.
- **Encapsulate logic behind a useful name.** When the same logic would appear a second time, extract it into a shared
  function, type, or constant named for what it means in the game or the module, not for how it works. A reader should
  understand a call site from the name and types alone. No unnamed magic numbers.
- **Small functions that do one thing.** If describing a function takes "and", or it needs comments to separate its
  parts, split it. Prefer early returns to deep nesting, and separate functions to boolean flags that switch behavior.
- **Derive instead of listing in parallel.** When adding a new kind of something (an obstacle type, a point pool, a
  setting) would mean editing a list or `switch` in several files, keep one registry or table and derive the rest from
  it: types, defaults, UI, and language keys.
- **Comments explain why, never what.** Do not write comments that restate the code; rename or extract until the code
  says it. Comments are for intent, non-obvious constraints, workarounds, and rule citations (see "PF2e rules are never
  stated from memory" below). No commented-out code and no history notes; git keeps history.
- **Document each fact once and link to it.** Do not restate the same behavior, rule, or command list across the README,
  `docs/`, TSDoc, and this file. Pick the one place that owns it and point to it from the others, so a change means
  updating one place. Docs describe intent and usage; they do not narrate what the code already shows.
- **Delete what is unused.** Remove dead code, unused exports and parameters, and leftover shims in the same change that
  makes them unused.

## Code rules for this module

- **Rules logic stays free of Foundry.** IP and AP math, caps, floors, band jumps, threshold triggers, Edge Point
  spending, party-size scaling, and feasibility estimates live in plain TypeScript modules with no Foundry or pf2e
  globals, so Vitest can test them without Foundry. Foundry hooks, documents, sockets, and UI call into that logic and
  stay thin.
- **PF2e rules are never stated from memory.** Take them from the `pf2e-infiltration` skill references (core rules, DC
  guide, published examples) and the `pf2e-compendium` MCP, and cite the source in code comments or docs where a number
  or rule comes from the book.
- **PF2e and Foundry internals are verified against source at the target version.** Before relying on a pf2e flag path,
  hook, enricher option, or data shape, check it in the pf2e 8.x or Foundry v14 source, not from recall. A local pf2e
  checkout on another version does not count.
- **Stored data is versioned.** Any change to the shape of stored document data bumps the module's schema version and
  ships a migration in the same PR, with tests for the migration.
- **All user-facing strings go in the language file** (English only for now) and are read through Foundry's i18n. No
  hard-coded UI text in templates or code.
- **No em dashes, anywhere:** UI strings, docs, code comments, commit messages, and PR descriptions. Use commas, colons,
  parentheses, or separate sentences.
- Keep the UI readable in both Foundry light and dark themes.

## The Foundry server

The campaign's Foundry server is shared and live. Its notes (access, paths, rules) are referenced from
`AGENTS.local.md`; read them before touching it.

- The server is read-only by default.
- Installing or updating this module on the server, or restarting Foundry, needs the user's explicit OK every time. An
  OK for one install does not cover the next.
- Never edit world databases on disk. World content changes go through Foundry's own import code inside a running
  Foundry.
- Test in a throwaway or duplicated world, never directly in the campaign world, unless the user says otherwise.
