# Design: the public database

Status: draft for approval (Phase 0 of [plan-job-search.md](../plan-job-search.md)).

This doc fixes the tables, the scoring change, the intake rules and the review states. Phase 1 builds from it.

## One store

Cloudflare D1 (a SQL database that Cloudflare hosts next to the Worker) holds every company, signal, piece of evidence and role. After the Phase 1 import, D1 is the source of truth.

- The YAML files in `registry/` become the import and export format. The nightly dump writes them back to git, so every change shows in git history.
- `web/registry.json` stays. The dump builds it, so the page still runs offline and in tests.
- Only the Worker writes to D1. Scripts and the scout write through the Worker API.

## Tables

```sql
-- One row per company.
CREATE TABLE companies (
  id            TEXT PRIMARY KEY,      -- slug, same as the 0.1 YAML file name
  name          TEXT NOT NULL,
  legal_name    TEXT,
  country       TEXT NOT NULL,         -- ISO 3166 alpha-2
  website       TEXT,
  size_band     TEXT,                  -- '1-10', '11-50', '51-200', '201-1000', '1001+'
  review        TEXT NOT NULL,         -- 'unreviewed', 'reviewed', 'hidden'
  depth         TEXT NOT NULL,         -- 'full', 'partial', 'light', 'none' (computed on write)
  identifiers   TEXT,                  -- JSON: sec_cik, b_lab_slug, warn_names
  created_at    TEXT NOT NULL,
  reviewed_at   TEXT
);

-- Careers boards, the same "<ats> <board>" pair verified-job-scout uses.
CREATE TABLE boards (
  company_id    TEXT NOT NULL REFERENCES companies(id),
  ats           TEXT NOT NULL,         -- greenhouse, ashby, lever, workable, workday, ...
  board         TEXT NOT NULL,
  last_ok       TEXT,                  -- last time the board answered
  PRIMARY KEY (ats, board)
);

-- One cited item. Several items can back one signal.
CREATE TABLE evidence (
  id            TEXT PRIMARY KEY,
  company_id    TEXT NOT NULL REFERENCES companies(id),
  signal        TEXT NOT NULL,         -- one of the 13 signal keys
  tags          TEXT NOT NULL,         -- JSON array, from the signal's controlled list
  kind          TEXT NOT NULL,         -- 'primary', 'company', 'leader', 'secondary', 'inferred'
  url           TEXT,                  -- null only for kind 'inferred'
  title         TEXT,
  publisher     TEXT,
  speaker       TEXT,                  -- kind 'leader' only: name and role, e.g. 'Jane Doe, founder and CEO'
  published     TEXT,
  accessed      TEXT NOT NULL,
  quote         TEXT,                  -- exact words; required for 'company' and 'leader'
  derived_from  TEXT,                  -- kind 'inferred' only: JSON array of evidence ids
  added_by      TEXT NOT NULL,         -- 'import', 'fetcher:edgar', 'enrich', 'intake', 'maintainer:<github login>'
  status        TEXT NOT NULL          -- 'extracted', 'claimed', 'verified', 'rejected'
);

-- The scored value per company and signal, rebuilt from its evidence on each write.
CREATE TABLE signals (
  company_id    TEXT NOT NULL REFERENCES companies(id),
  signal        TEXT NOT NULL,
  value         TEXT,
  tags          TEXT NOT NULL,         -- JSON array
  status        TEXT NOT NULL,         -- 'verified', 'claimed', 'extracted', 'unknown'
  tier          TEXT NOT NULL,         -- best evidence kind behind the tags
  summary       TEXT,
  stale_since   TEXT,
  open_questions TEXT,                 -- JSON array
  PRIMARY KEY (company_id, signal)
);

-- Each role the scout saw.
CREATE TABLE roles (
  id            TEXT PRIMARY KEY,      -- '<ats>:<board>:<job id>'
  company_id    TEXT NOT NULL REFERENCES companies(id),
  title         TEXT NOT NULL,
  function      TEXT NOT NULL,         -- 'engineering', 'product', 'design', 'data', 'research', 'other'
  level         TEXT,                  -- 'junior', 'mid', 'senior', 'staff', 'lead', 'director', 'exec'
  location      TEXT,
  remote        INTEGER,               -- 0 or 1
  pay_min       INTEGER,
  pay_max       INTEGER,
  url           TEXT NOT NULL,
  first_seen    TEXT NOT NULL,
  last_seen     TEXT NOT NULL,
  closed_at     TEXT
);

-- Companies and roles waiting for checks.
CREATE TABLE intake (
  id            TEXT PRIMARY KEY,
  received_at   TEXT NOT NULL,
  source        TEXT NOT NULL,         -- 'scout', 'form'
  payload       TEXT NOT NULL,         -- the request body, after clipping
  state         TEXT NOT NULL,         -- 'queued', 'accepted', 'merged', 'rejected'
  reason        TEXT,
  company_id    TEXT
);

-- Append-only log. No UPDATE or DELETE ever runs on this table.
CREATE TABLE changes (
  seq           INTEGER PRIMARY KEY AUTOINCREMENT,
  at            TEXT NOT NULL,
  writer        TEXT NOT NULL,         -- same values as evidence.added_by
  table_name    TEXT NOT NULL,
  row_key       TEXT NOT NULL,
  before        TEXT,                  -- JSON, null on insert
  after         TEXT,                  -- JSON, null on delete
  reason        TEXT                   -- for corrections: the issue URL
);
```

## Evidence kinds and confidence

0.1 has three source kinds: `primary`, `company` and `secondary`. The design adds two:

- `leader`: a public statement by a founder or leader who speaks for the company, such as an essay, a talk or a LinkedIn post. The row keeps the speaker's name and role.
- `inferred`: a conclusion Claude draws from two or more other evidence rows. It has no URL of its own and lists the rows in `derived_from`.

A signal's confidence is the lower of two numbers:

| Status | Factor | Meaning |
|---|---|---|
| `verified` | 1.0 | A person read a `primary` or `company` source that says it |
| `claimed` | 0.5 | Only `secondary` sources say it, or nobody read the source in full |
| `extracted` | 0.5 | A machine found it and no person checked it yet |

| Tier cap | Factor | From the best evidence kind |
|---|---|---|
| Filing | 1.0 | `primary` |
| Company statement | 1.0 | `company` |
| Leader statement | 0.35 | `leader` |
| Inferred | 0.2 | `inferred` |
| Secondary | 0.5 | `secondary` |

Then the 0.1 stale rule halves it.

**Change from the plan.** The plan gave company statements 0.5. This design keeps 0.1's rule: a person who reads a company's own words marks the signal `verified`, at 1.0. An unreviewed company statement still scores 0.5, through the `extracted` status. This keeps the 0.1 ranking the same after the import, which the Phase 1 check needs.

Examples:

| Evidence | Status | Confidence |
|---|---|---|
| Patagonia's ownership page, read by a maintainer | `verified` | 1.0 |
| A mission page the enrichment job found | `extracted` | 0.5 |
| A founder essay, read by a maintainer | `verified` | 0.35 |
| A founder essay the enrichment job found | `extracted` | 0.35 |
| "Funded by customers", from a pricing page and a founder post | `extracted` | 0.2 |

## Evidence depth

The Worker computes `companies.depth` on each write, from evidence that is not `rejected`:

| Depth | Rule |
|---|---|
| `full` | At least one signal has `primary` evidence |
| `partial` | No `primary`, but at least one signal has `company` evidence |
| `light` | Only `leader`, `inferred` or `secondary` evidence |
| `none` | No evidence yet: a fresh intake |

`none` companies never show on the match page. They wait for enrichment.

## The founder mission signal

`founder_mission` is signal 13. Its evidence kinds are `leader` and `inferred`, plus `company` for a founding letter on the company's own site.

| Group | Tags |
|---|---|
| Protection | `states_purpose`, `long_term_intent`, `people_commitment`, `customer_funded`, `exit_focus` |
| Completeness | `founder_values`, `values_trace`, `world_mission`, `bold_goal`, `growth_culture` |

Fit rules for the match (the same scale as 0.1: meets, partial, neutral, concern, against):

- `exit_focus` is `against` if the person cares about investor pressure (`market_pressure` weight 2 or 3). Otherwise it is a `concern`.
- Three or more protection tags, without `exit_focus`: `meets`. One or two: `partial`.
- Completeness tags do not change the score. The card shows them as a 0 to 5 count, with the quotes. The reason: the book gives no evidence that a complete mission protects jobs. Protection tags tie to the plan's goal.

The weight of `founder_mission` comes from a new mission question in Phase 2: "How much do you trust a founder's own words?"

## People in the evidence

- `speaker` holds the name and role of a leader who speaks for the company in public. No other personal data goes into any table.
- A LinkedIn post enters only through a person's submission (`POST /api/lodelock/v1/evidence`) as a URL plus a pasted quote. No code fetches LinkedIn.
- A removal request through the correction process sets the evidence to `rejected` and clears `speaker` and `quote`. The `changes` row keeps the reason but not the removed text.

## Intake

`POST /api/lodelock/v1/intake` takes the body in [formats/intake.schema.json](formats/intake.schema.json).

Checks, in order. The first that fails rejects the item with a reason:

1. The body passes the schema, after the Worker clips each string.
2. Rate limit: 60 items an hour per sender key, 20 an hour per IP for a sender with no key.
3. The board answers its public API with at least one job.
4. The website resolves and is not a job board, an aggregator or a staffing agency (the scout's blocklist).
5. Duplicate check: the same board, the same website domain, or a close name match. A duplicate merges its roles into the known company.
6. Daily cap: at most 50 new companies a day, so review keeps up.

A company that passes gets `review = 'unreviewed'` and `depth = 'none'`, and enters the enrichment queue.

## Review states

| State | Shows on the match page | Who sets it |
|---|---|---|
| `unreviewed` | Yes, with the label "Unreviewed" | Intake |
| `reviewed` | Yes | A maintainer |
| `hidden` | No | A maintainer, for a bad intake or a removal request |

A maintainer review means: open each `extracted` evidence row, read the source, then set it to `verified`, `claimed` or `rejected`.

## Enrichment

A queued Worker job (Cloudflare Queues) runs per company:

1. Fetch the website's home, about, mission, values, careers and blog index pages. Follow `robots.txt`. Use an honest User-Agent, as the 0.1 fetchers do.
2. Send the page text to Claude with a structured output schema. Ask for candidate evidence rows: signal, tags, kind, quote and URL.
3. Keep a row only if its quote appears word for word in the fetched text of its URL, after whitespace is normalized.
4. Save the rows as `extracted`. Rebuild the signals and the depth.

Cost cap: 200 companies a day. Each run is about one Claude call of 8,000 tokens in and 1,500 out.

## Read API

All routes are `GET`, need no key and allow 120 requests a minute per IP.

| Route | Returns |
|---|---|
| `/api/lodelock/v1/companies?depth=&review=&signal=&tag=` | Company list with signals, no evidence |
| `/api/lodelock/v1/companies/<id>` | One company with every evidence row that is not `rejected` |
| `/api/lodelock/v1/companies/<id>/roles?open=1&since=` | Roles for one company |
| `/api/lodelock/v1/roles?function=&level=&open=1` | Roles across companies |
| `/api/lodelock/v1/changes?after=<seq>` | The change log, 500 rows a page |

## Write API

| Route | Who | Lands as |
|---|---|---|
| `POST /v1/intake` | Anyone. A sender key raises the rate limit. | `intake` row |
| `POST /v1/evidence` | Anyone | `extracted` evidence, unreviewed |
| `POST /v1/roles` | Scout key | Role inserts, `last_seen` updates and closes |
| `PUT /v1/companies/<id>` | Maintainer key | Any edit, with a reason |

Keys live in Worker secrets. Maintainer keys map to a GitHub login for the `changes.writer` field.

## Nightly dump

A scheduled Worker writes:

- `dump/companies.json` and `dump/roles.csv`, under CC BY 4.0, to a GitHub release named by date.
- The YAML files under `registry/`, by a pull request the bot merges after the `validate` check passes.

A fresh D1 database rebuilds from the latest dump with `scripts/import-registry.mjs`.

## Open questions for approval

1. Should the bot merge the nightly YAML pull request without a person? The default says yes, because the Worker already logged every change.
2. Is 50 new companies a day the right intake cap?
3. Should completeness tags stay out of the score? The default keeps them out.
