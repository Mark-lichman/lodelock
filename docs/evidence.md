# How evidence grows

This page follows one company from its first sighting to a reviewed record. The rules for each signal are in [signals.md](signals.md). The tables and routes are in [database.md](database.md). A map of every source is in [data-sources.md](data-sources.md).

## 1. The scout sees a company

verified-job-scout finds a role on a job board and sends the company, the board and its open roles to `POST /v1/intake`. The Worker checks that the board answers, that the website answers, and that the company is not a job board, a staffing agency or a duplicate. A company that passes gets a record:

- review state `unreviewed`
- country `XX` (unknown) if the scout gave none
- no signals yet, so evidence depth `none`
- `enrich_state = queued` if it has a website

A company at depth `none` stays off the match page until it has evidence.

## 2. Enrichment reads the company's own pages

The hourly cron takes up to `ENRICH_PER_RUN` queued companies. For each one, it reads the company's own site (about, mission, values, careers, blog) within its `robots.txt` rules, and asks Claude for candidate evidence with exact quotes. A quote counts only if it appears word for word on the page it came from. One company is one Claude call.

- A candidate for a signal the record does not have yet goes into the record with status `extracted`.
- A candidate for a signal the record already has waits as a `cand:` row for a maintainer.

## Free checks

`scripts/free-checks.mjs` fills three signals with no AI call, so it costs nothing. It fills only a signal the record does not have yet, and writes through the API with a maintainer key.

| Signal | Source | Status | How it matches |
|---|---|---|---|
| `b_corp` | The B Lab directory page for the company | verified, or claimed if B Lab blocks the page read | The page title must say "Certified B Corporation" and name the company. A name match alone is claimed, for a reviewer to confirm |
| `legal_purpose` | The company's own pages, within `robots.txt` | extracted | A sentence with "we", "our" or the company's name says "benefit corporation" or "PBC" |
| `layoffs` | State WARN notices (layoff notices that state law requires) from the last 10 years: California from July 2026 and Texas 2024 to 2026 from the states' own files, and about 40 other states and DC from [Big Local News](https://github.com/biglocalnews/warn-github-flow) at Stanford University, which gathers each state's records (Apache 2.0 license) | verified | The notice's company name, without the site and the legal suffix, equals the company's name |

- A company with no WARN notice gets no `layoffs` signal, because the notices cannot prove there were no layoffs. Some states publish only part of their history, and small layoffs need no notice.
- Notices older than 10 years are left out, because an old notice often names a different company that once used the name.
- Big Local News leaves out amended notices, so each notice counts once.
- A company with a layoff history already gets each new WARN notice added to it, so the company page lists every notice. The record keeps its own status, and its summary gains one sentence on the notices added. A notice with the same date and source is never added twice.
- A notice with a layoff date in the future waits. The first run on or after that date adds it.
- A layoff in the last 90 days also shows as a caution on the match page. See [fit.md](fit.md#likely-to-hire-soon).
- The B Lab site allows search and reference use and bans AI training. The check stores a link and one sentence, and sends nothing to a model.
- B Lab blocks automated reads. Save https://www.bcorporation.net/sitemap.xml in a browser, then pass `--bcorp-sitemap=<file>`.
- California's earlier years exist only as PDF files, so the check skips them for now.

```
LODELOCK_API=https://jointlc.org/api/lodelock/v1/ LODELOCK_MAINTAINER_KEY=... node scripts/free-checks.mjs --dry-run
```

## Website check

`scripts/check-websites.mjs` compares each company's saved website with the website its own job board names. Intake guesses a website from the board name, and a guess often lands on another company: `headway.com` is a disk-drive parts maker, not Headway the mental health company. No AI call, so it costs nothing.

| Board | Where the website comes from | Trusted when |
|---|---|---|
| Ashby | The board's `publicWebsite` field | Always |
| Workable | The account's `url` field | Always |
| Greenhouse, Lever | The first link on the board page that is not a script, image, tracker or social site | The link's domain carries a word from the company id or board name |

- Without `--apply` the script only reports. With `--apply` and a maintainer key, it saves each trusted fix, with the board as the reason.
- It reads `GET /v1/boards` for the list of boards.
- Run it before enrichment and before the free checks, because both read the company's own pages.

```
LODELOCK_API=https://jointlc.org/api/lodelock/v1/ node scripts/check-websites.mjs --only=unreviewed
```

## 3. Anyone adds a link

`POST /v1/evidence` takes a link and the exact words from anyone, such as a founder essay or a public post. It waits as a `sub:` row, unreviewed, and counts toward no score. A link on the company's own site counts as the company's words. Any other site counts as press. At most 20 submissions wait per company. From any copy of Lodelock, `npm run contribute` sends a submission to the shared registry. See [AGENTS.md](../AGENTS.md).

## 4. How much each piece counts

| Source kind | Examples | Counts at most |
|---|---|---|
| `primary` | SEC filings, state records, B Lab, WARN notices | 1 |
| `company` | Charter, website mission page, annual letter | 1 |
| `secondary` | Press, reviews | 0.5 |
| `leader` | A founder essay, a talk, a public post by a leader | 0.35 |
| `inferred` | A pattern read from several items, each cited | 0.2 |

The signal's status caps it too: `verified` 1, `claimed` and `extracted` 0.5. The lower of the two caps wins. A stale signal counts half again.

The company's **evidence depth** shows on every card:

| Depth | Means |
|---|---|
| Full | At least one filing or record |
| Partial | The company's own words, no filing |
| Light | Press, leader statements or inferences only |
| None | No evidence yet. Hidden from the match page. |

## 5. A maintainer reviews it

Unreviewed companies show on the match page with an "Unreviewed" label. A maintainer clears the backlog with `scripts/review.mjs`:

```
LODELOCK_API=https://jointlc.org/api/lodelock/v1/ node scripts/review.mjs list
LODELOCK_API=... node scripts/review.mjs show figma
LODELOCK_API=... LODELOCK_MAINTAINER_KEY=... node scripts/review.mjs approve figma --reason="checked site, board and quotes"
```

Before approving, the maintainer:

1. Checks that the website and the job board belong to the company.
2. Sets the country, because `approve` refuses a company still at `XX`.
3. Reads each extracted quote on its page, and sets the signal to `verified` or removes it, with a `PUT`.
4. Copies a good waiting candidate into the record, or leaves it.

`approve` changes only the review state and `last_reviewed`. Every write lands in the change log with the maintainer's key and the reason.

## 6. The public copy

The nightly job copies the database to `registry/*.yaml` in git and publishes the dump under CC BY 4.0. The match page reads the live database, so a reviewed company shows there within two hours. A copy of Lodelock with no database reads `web/registry.json`, built from those files.

## People in the evidence

A leader statement keeps the leader's name and role, because they speak for the company in public. The database stores no profiles of other employees and no personal data beyond a quote and its link. No code fetches LinkedIn. Anyone named in the evidence can ask for removal through the [correction process](corrections.md).
