# Lodelock

A public registry of companies whose governance protects their mission, plus a web tool to plan a job search there. The registry is YAML in `registry/`. The pages are in `web/`. The Cloudflare Worker and its D1 database are in `worker/`.

@CONTRIBUTING.md

Before you add registry data, read [AGENTS.md](AGENTS.md). Every copy sends data to the one shared registry with `npm run contribute`.

## Checks

Run all four before you commit. CI (`.github/workflows/validate.yml`) runs the same four.

```sh
npm ci
npm run validate
node scripts/build-registry.mjs --check
npm test
```

Node 20 or later. `npm run serve` opens the tool at http://localhost:5190/?demo=sit.

## Rules

- A registry claim needs a source you read in full. Never mark a claim `verified` from a summary.
- One company, or one kind of fix, per pull request.
- Write neutral words: what a source says, not a judgment.
- A schema change to the database is a new numbered migration in `worker/db/migrations/`. Never edit an applied migration.
- If a change adds a migration, say so in the CHANGELOG entry, with the `wrangler d1 migrations apply` step.

## Branches and releases

- Work on a branch, `fix/<topic>` or `feat/<topic>`, and open a pull request to `main`.
- A release is its own pull request from `release/v<version>`. Use the `/release` skill.
- jointlc.org serves Lodelock from the tag pinned in `lodelock.json` in the jointlc repo (`C:/Projects/lc-lodelock`, GitHub `Mark-lichman/jointlc`). A release reaches users only after that pin merges and the site deploys.

## Docs

- `docs/database.md`: the D1 schema, the write API and setup.
- `docs/launch.md`: the jointlc.org runbook.
- `docs/signals.md`: what each registry signal means and how to source it.

# Compact instructions

When you compact, keep: the branch and pull request in progress, the version being released, any migration number added, and check results.
