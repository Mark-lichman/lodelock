# Where the data comes from

Lodelock joins two kinds of data: public facts about companies, and private facts about you. This page shows every source, what it adds and what happens to it. The rules for each signal are in [signals.md](signals.md).

- [The whole picture](#the-whole-picture)
- [Sources about a company](#sources-about-a-company)
- [Sources about jobs](#sources-about-jobs)
- [From a web page to a verified claim](#from-a-web-page-to-a-verified-claim)
- [Data about you](#data-about-you)
- [When each source is read](#when-each-source-is-read)
- [Sources Lodelock does not read](#sources-lodelock-does-not-read)

## The whole picture

Read it from left to right. Public sources feed one database. The pages compare that database with a profile that stays in your browser.

```mermaid
flowchart LR
  subgraph public["Public sources"]
    names["<b>Company names</b><br/>job scout, requests,<br/>Wikidata, job board list,<br/>seed list"]
    own["<b>Company websites</b><br/>about, mission, legal,<br/>careers pages"]
    records["<b>Public records</b><br/>SEC, WARN notices, B Lab,<br/>state registries, USAspending"]
    boards["<b>Job boards</b><br/>Greenhouse, Ashby, Lever,<br/>Workable, SmartRecruiters"]
    people["<b>Anyone</b><br/>a link and an exact quote"]
  end

  review{{"A maintainer<br/>reviews each claim"}}
  db[("<b>Shared registry</b><br/>database on jointlc.org")]
  git["<b>This repository</b><br/>registry/*.yaml<br/>copied every night"]

  subgraph browser["Your browser"]
    you["<b>Your data</b><br/>resume, mission, plans"]
    pages["<b>Lodelock pages</b><br/>match, company, plan, tracker"]
  end

  names --> db
  own --> db
  records --> db
  boards --> db
  people --> db
  db <--> review
  db --> git
  git --> pages
  db -->|"live roles and hiring signs"| pages
  you --> pages
```

## Sources about a company

These sources fill the fourteen governance signals, such as who owns the company and what its charter says.

```mermaid
flowchart LR
  site["Company's own pages"]
  blab["B Lab directory"]
  warn["State WARN notices<br/>and Big Local News"]
  edgar["SEC EDGAR filings"]
  state["State business registries<br/>NY, CO, OR, TX"]
  anyone["Submitted links<br/>and quotes"]

  site --> s1["Legal purpose, ownership, founders,<br/>mission, automation stance"]
  blab --> s2["B Corp"]
  warn --> s3["Layoffs"]
  edgar --> s4["Ownership, founder control,<br/>market pressure, capital allocation"]
  state --> s5["Headquarters country"]
  anyone --> s6["Any signal,<br/>after a review"]
```

| Source | What it adds | How Lodelock reads it | Code |
|---|---|---|---|
| The company's own website | Exact quotes about legal form, ownership, founders, mission and AI use | Fetches public pages that `robots.txt` allows. A quote counts only if it is on the page word for word | [`worker/enrich.js`](../worker/enrich.js), [`worker/own-pages.js`](../worker/own-pages.js) |
| [B Lab directory](https://www.bcorporation.net/en-us/find-a-b-corp/) | B Corp certification | A person saves the site's page list, because B Lab blocks automated reads. The script matches names | [`scripts/free-checks.mjs`](../scripts/free-checks.mjs) |
| State WARN notices (layoff notices that US law requires) from California and Texas | Layoff dates and sizes | The states' own files | [`scripts/free-checks.mjs`](../scripts/free-checks.mjs) |
| [Big Local News](https://github.com/biglocalnews/warn-github-flow) at Stanford University (Apache 2.0) | WARN notices from about 40 other states and DC | One public file | [`scripts/free-checks.mjs`](../scripts/free-checks.mjs) |
| [SEC EDGAR](https://www.sec.gov/edgar) | Annual reports, proxy statements, listing documents, large shareholders | A contributor reads the filing for the claim. A weekly job lists new filings as leads | [`scripts/update/edgar.mjs`](../scripts/update/edgar.mjs) |
| Open registries of New York, Colorado, Oregon and Texas | Where a company is based | A maintainer looks up the open records | [`web/registries.js`](../web/registries.js) |
| Press, reviews and leaders' own essays | Context for any signal. They count less than a filing: see [the caps](signals.md#source-kinds) | A contributor reads the article | [`docs/evidence.md`](evidence.md#4-how-much-each-piece-counts) |

### Where company names come from

A name alone proves nothing. Each of these sources only says that a company exists, and the signals come from the table above.

| Source | What it adds |
|---|---|
| [verified-job-scout](https://github.com/Mark-lichman/verified-job-scout) | Companies with open technical jobs, through [the intake route](database.md#intake) |
| The "Ask Lodelock to score it" form | Companies a job seeker asks for |
| [`npm run contribute`](../AGENTS.md) and issue forms | Companies from contributors and their agents |
| [Wikidata](https://www.wikidata.org) (CC0) | Cooperatives, credit unions and other companies with a distinct owner, added in batches by a maintainer |
| [A public list of job boards](https://github.com/kalil0321/ats-scrapers) (CC0 data) | Companies that hire through a public job board, added in batches by a maintainer |
| [The seed list](seed-list.md) | The first companies, many of them named in *Incorruptible* |

## Sources about jobs

These sources answer two questions: which roles are open now, and which companies are likely to hire soon.

```mermaid
flowchart LR
  scout["verified-job-scout"] --> roles
  ats["Company job boards<br/>public APIs"] --> roles
  roles[("Roles, with first<br/>and last day seen")]
  formd["SEC Form D<br/>fund raises"] --> growth
  usa["USAspending.gov<br/>federal contracts"] --> growth
  growth[("Growth events")]
  roles --> fit["Hiring fit<br/>and work like yours"]
  roles -->|"pace of new roles"| soon
  growth --> soon["Likely to hire soon"]
  warn["WARN notices"] -->|"caution"| soon
  roles --> mail["Daily job email"]
```

| Source | What it adds | Code |
|---|---|---|
| Greenhouse, Ashby, Lever, Workable and SmartRecruiters | Open roles and posting text, from each board's public API. A role the board drops is closed | [`worker/roles.js`](../worker/roles.js), [`worker/intake.js`](../worker/intake.js) |
| verified-job-scout | Roles it saw, with the day it first saw each one | [`worker/intake.js`](../worker/intake.js) |
| SEC Form D (a private company's notice of a share sale) | Fund raises | [`scripts/growth-signals.mjs`](../scripts/growth-signals.mjs) |
| [USAspending.gov](https://www.usaspending.gov) | Federal contracts of $100K or more | [`scripts/growth-signals.mjs`](../scripts/growth-signals.mjs) |

[fit.md](fit.md#likely-to-hire-soon) explains how long each sign counts and how strong the research behind it is.

## From a web page to a verified claim

Lodelock never treats something a machine found as checked. Each claim carries a status, and the pages show it.

```mermaid
flowchart TD
  page["A public page"] --> robots{"Does robots.txt<br/>allow the read?"}
  robots -->|No| stop["Lodelock does not read it"]
  robots -->|Yes| quote{"Is the quote on the<br/>page word for word?"}
  quote -->|No| drop["Dropped"]
  quote -->|Yes| extracted["<b>extracted</b><br/>shown as not reviewed,<br/>counts at most half"]
  extracted --> human{"Does the source,<br/>read in full, say this?"}
  human -->|"Yes, a filing or<br/>the company's own words"| verified["<b>verified</b>"]
  human -->|"Only press says it"| claimed["<b>claimed</b><br/>counts at most half"]
  human -->|No| removed["Removed"]
  verified -->|"Not read again<br/>for 365 days"| stale["Marked stale,<br/>counts at half weight"]
  stale -->|"Read again"| verified
```

Two things follow from this:

- A company counts as reviewed only after a maintainer approves it. That needs a known country. Until then the match page labels it "Unreviewed".
- Every write goes in a [public change log](https://jointlc.org/api/lodelock/v1/changes) with the writer and the reason.

## Data about you

Your data is a separate source, and it does not go in the registry.

```mermaid
flowchart LR
  subgraph browser["Stays in your browser"]
    resume["Resume and stories"]
    mission["Mission and what you want"]
    plans["Plans and tracker"]
  end
  resume -->|"only if you press Send,<br/>without your name and contact lines"| claude["Claude<br/>(Anthropic)"]
  mission -->|"only if you ask for<br/>an AI plan draft"| claude
  mission -->|"only if you turn on<br/>Save my profile"| account[("Your account<br/>on jointlc.org")]
  account -->|"only if you turn on<br/>the daily job email"| mail["Email of new roles"]
```

| Your data | Where it goes |
|---|---|
| Resume text | Stays in your browser. The optional AI read sends it to Claude without your name and contact lines, after you see the exact text |
| Mission, titles, places and pay floor | Stay in your browser. The optional saved profile copies them to your account, and you can delete the copy at any time |
| Skills, picked stories and mission, for an AI plan draft | Go to Claude when you ask for the draft. [strategy.md](strategy.md#two-ways-to-make-a-plan) lists every field |
| Your email, on jointlc.org only | Goes to The Learning Collective's contact list when you join. A copy you run yourself asks for none |

## When each source is read

| When | What runs | Where |
|---|---|---|
| When you open a company page | A read of its job boards, if the last one is over an hour old | The Worker |
| Every hour | Up to 20 job boards, oldest check first | The Worker |
| Every hour, if `ENRICH_PER_RUN` is above 0 | AI reads of queued companies' own pages | The Worker |
| Every night | The database is copied to `registry/*.yaml` and published as a [release](https://github.com/Mark-lichman/lodelock/releases) | [`nightly-dump.yml`](../.github/workflows/nightly-dump.yml) |
| Every Monday | New SEC filings and Texas WARN notices, as leads for a person to read. B Lab blocks the read, so the report lists its pages to check by hand | [`weekly-update.yml`](../.github/workflows/weekly-update.yml) |
| When a maintainer runs them | The free checks (B Corp, benefit corporation, layoffs) and the growth check (fund raises, contracts) | [`scripts/`](../scripts) |

The SEC asks each client for a contact address. Without the `SEC_USER_AGENT` setting, the weekly job and the growth check skip the SEC.

## Sources Lodelock does not read

- **LinkedIn.** No code fetches it. A page can link a LinkedIn search that you run yourself.
- **Sites that block automated reads.** Lodelock never gets around a block. The registries of California and Delaware are two examples, so a person checks those by hand.
- **Private or paid data about people.** The registry keeps no profile of an employee. A leader's public statement keeps the leader's name and role.

## Use the data

The registry is open under [CC BY 4.0](../LICENSE-DATA). Read it from the [API](database.md#read-api), the [nightly release](https://github.com/Mark-lichman/lodelock/releases) or `registry/*.yaml`. To add to it, see [One registry](../CONTRIBUTING.md#one-registry).
