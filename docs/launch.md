# Launch 0.2 on jointlc.org

This runbook takes Lodelock 0.2 live at jointlc.org/lodelock/, with the public database behind it. Each step names who does it. Steps marked **costs money** start paid Claude calls.

## 1. Release v0.2.0 (maintainer)

1. Merge the launch pull request. `package.json` and the CHANGELOG already say 0.2.0.
2. Tag the merge commit `v0.2.0` and publish a GitHub release with the CHANGELOG section.

## 2. Point jointlc.org at the release (maintainer)

In the jointlc.org repo:

1. Set `ref` in `lodelock.json` to `v0.2.0`.
2. Mount every Lodelock route: `/api/lodelock/strategy`, `/api/lodelock/profile` and `/api/lodelock/v1/*`. Import `handle` and `scheduled` from `vendor/lodelock/worker/index.js`.
3. Give Lodelock its own rate limit bindings. jointlc.org already uses `READ_LIMIT` for its own routes at 4 a minute, which is too low for Lodelock's pages. Bind Lodelock's limits under `LODELOCK_*` names and pass them to `handle()` under Lodelock's names:

| Lodelock reads | jointlc.org binding | Limit |
|---|---|---|
| `STRATEGY_LIMIT` | `STRATEGY_LIMIT` (exists) | 3 a minute |
| `READ_LIMIT` | `LODELOCK_READ_LIMIT` | 120 a minute |
| `SUBMIT_LIMIT` | `LODELOCK_SUBMIT_LIMIT` | 5 a minute |
| `INTAKE_LIMIT` | `LODELOCK_INTAKE_LIMIT` | 10 a minute |

4. Add the D1 binding `DB`, with `migrations_dir` set to `vendor/lodelock/worker/db/migrations`.
5. Add the cron trigger `17 * * * *` and call Lodelock's `scheduled()` from the Worker's `scheduled` handler.
6. Add the vars `ENRICH_PER_RUN: "0"` and `BOARD_CHECKS_PER_RUN: "20"`. Enrichment stays off until step 5 below.

## 3. Create the database (maintainer, Cloudflare account)

In the jointlc.org repo, after `node lodelock.cjs` fetched the release:

1. `npx wrangler d1 create lodelock`. Put the id it prints into the `DB` binding.
2. `npx wrangler d1 migrations apply lodelock --remote`
3. In the Lodelock repo, `npm run seed`. Then, in the jointlc.org repo, `npx wrangler d1 execute lodelock --remote --file <lodelock>/worker/db/seed.sql`.
4. `npx wrangler secret put LODELOCK_KEYS`: the JSON map from each key's SHA-256 to its writer ([database.md](database.md#write-api)). Make one `maintainer:`, one `fetcher:` and one `scout:` key.
5. `npm run build`, then `npx wrangler deploy`.

The site already has `ANTHROPIC_API_KEY` for `/sit/` and the plan drafts. Lodelock's profile read and enrichment use the same key.

## 4. Turn on the jobs (maintainer, GitHub settings)

In the Lodelock repo settings:

- Variable `LODELOCK_API` = `https://jointlc.org/api/lodelock/v1/`. The nightly copy starts.
- Secret `LODELOCK_FETCHER_KEY`: the fetcher key. The weekly update starts sending stale marks.
- **Actions > General**: allow GitHub Actions to create and approve pull requests.

In verified-job-scout's `config.toml`:

```toml
[lodelock]
enabled = true
api = "https://jointlc.org/api/lodelock/v1/intake"
key_env = "LODELOCK_SENDER_KEY"
```

Set `LODELOCK_SENDER_KEY` to the scout key. The key is optional, but without it closed roles are not marked. The next scout run sends its companies and roles.

## 5. Turn on enrichment (maintainer) **costs money**

Set `ENRICH_PER_RUN` to `"5"` in the jointlc.org `wrangler.jsonc` and deploy. Each company is one Claude call, so 5 a run is at most 120 calls a day. Set it back to `"0"` to pause.

## 6. Check the full flow live

| Step | Page | Check |
|---|---|---|
| Profile | `/lodelock/profile.html` | Paste a resume, read it here, save. "Read it with AI" shows the text before it sends (**costs money**: one call). |
| Mission | `/lodelock/` | Answer the questions, or open with a saved `/sit/` map. |
| Fit | `/lodelock/match.html` | The bar shows the search length. Cards show hiring fit. No "Hiring data is offline". |
| Company | `/lodelock/company.html?id=duolingo` | Roles load after a live board read. A keyword check runs on one open role. |
| Plan | `/lodelock/plan.html?company=duolingo` | The target role cites the roles history. Touchpoints have dates. "Draft with AI" works (**costs money**: one call). |
| Tracker | `/lodelock/tracker.html` | Mark a step done, then add the calendar file to a calendar. |

## 7. Clear the review backlog (maintainer)

Follow [evidence.md](evidence.md#5-a-maintainer-reviews-it): `node scripts/review.mjs list`, check each company, set its country, then `approve`. The backlog is clear when `list` prints "The backlog is empty."

## Known gaps

- The match page reads `registry.json`, which the nightly copy builds. A company from the scout reaches the match page after its review, the nightly copy, and a jointlc.org build that pins the new release.
- Workday and iCIMS boards have no public job list, so their roles are never checked live.
