# Changelog

## Unreleased

- **Public database:** company records in Cloudflare D1, a public read API, a write API with hashed keys, an append-only change log, seed SQL from YAML or a dump, and a nightly job that copies the database back to git and publishes a release. See docs/database.md.

- **Light evidence:** two new source kinds (`leader`, `inferred`), an `extracted` status, caps on how much each kind counts, and an evidence depth per company (full, partial, light). See docs/signals.md.
- **New signals:** `founder_mission`, with five protection tags and five completeness tags, and `automation_stance`, with product and inside positions, the roles helped or replaced, and a softening statement. Two new mission questions weight them.
- **Duolingo:** added from press reports of its April 2025 AI memo. It scores "does not fit" for a person who wants to avoid companies that replace people.
- **Company page:** `web/company.html` shows layoff history first, then people and automation, founder mission, the other signals and evidence waiting for review. The match page links to it, shows each company's depth and review state, and can hide light companies.
- **Enrichment and submissions:** `POST /v1/companies/<id>/enrich` reads a company's own pages with Claude and keeps only quotes found word for word. `POST /v1/evidence` takes a link and a quote from anyone, for review.
- **Scout intake:** `POST /v1/intake` takes companies, boards and roles from verified-job-scout, after checks: the board answers, the site answers, no job boards, duplicates merge, rate limits and a daily cap. See docs/database.md#intake.
- **Roles history:** each role keeps `first_seen`, `last_seen` and `closed_at`, with a function and a level from its title.
- **Enrichment queue:** an hourly cron enriches new companies, at most `ENRICH_PER_RUN` (5) a run. Companies with no evidence yet stay off the match page.
- **Profile:** `web/profile.html` reads a pasted resume in the browser with word lists, or with Claude after it shows the exact text it sends, with no name or contact lines. It exports job scout's `profile.md` and config parts, and imports them back. See docs/profile.md.
- Rankings shift slightly: the two new signals add to every company's best possible score, so near ties swap places. No company moves on or off the ruled-out list.

## 0.1.0 (first release)

- **Registry:** 30 companies with cited governance signals, a schema, a signal guide and a validator.
- **Mission:** reads the jointlc.org/sit/ map, asks ten governance values questions and exports a mission file.
- **Match:** ranks every company against the mission and shows the evidence behind each signal.
- **Evidence update:** a weekly job checks SEC EDGAR, B Lab and Texas WARN notices, marks stale signals and opens a pull request.
- **Strategy:** a 90-day plan per company, from a template or drafted with Claude through the Worker.
- **Launch:** a correction process, issue forms, a pull request checklist and a theme hook for host sites.
