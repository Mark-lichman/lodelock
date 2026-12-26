# Job search plan

Lodelock 0.1 answers one question: which companies protect their mission? This plan adds a second question: which of those companies hire someone like me, and how do I get noticed there?

It also changes how the registry grows. The registry moves into a public database, and verified-job-scout feeds it. Each time the scout finds a company or a role, the database gains a record. Small companies with no filings still get a record, scored loosely from lighter evidence such as founder essays and public posts.

The new flow for a job seeker has three steps:

1. **Profile.** The person pastes a resume and sets role preferences. The fields match the profile and rules in [verified-job-scout](https://github.com/Mark-lichman/verified-job-scout).
2. **Fit.** Lodelock ranks mission-aligned companies by governance (the existing match) and by hiring fit (does the company hire for this person's expertise?).
3. **Attention strategy.** For each target company, Lodelock drafts a 6 to 12 month plan. The goal: one person inside the company knows the job seeker's work before a role opens.

## Who it is for

Experienced engineers, designers, product managers and researchers. They pick 3 to 10 companies and work toward them for months, instead of sending 200 applications.

## Principles

- **Public data, private people.** The database holds companies, roles and evidence, and anyone can read it. A job seeker's resume and profile never enter it. They stay in the browser.
- **Every claim cites a source.** This holds for every evidence tier, including the loose ones.
- **Show how strong the evidence is.** A company scored from one founder essay must look different from one scored from filings.
- **No invented people.** Lodelock never names a person it cannot cite. The strategy names the role to reach, plus the searches that find the person.
- **No scraping of people sites.** Lodelock does not scrape LinkedIn or any site whose terms forbid it. LinkedIn evidence enters only as a link and a quote that a person submits.
- **Live jobs only.** Open roles come from each company's own applicant tracking system (ATS, the system that hosts its job board).
- **AI is optional for job seekers.** Every job seeker step works without the AI. The AI steps improve it.

## The public database

### Where it lives

Cloudflare D1 (a SQL database that Cloudflare hosts next to the Worker). The Lodelock Worker already runs on Cloudflare, so the API and the data sit in one place.

- **Read:** a public API, `GET /api/lodelock/v1/...`, with no key and a rate limit.
- **Bulk copy:** a nightly dump as JSON and CSV, under CC BY 4.0, published to a GitHub release. The dump also lands in git, so the history of every change stays public.
- **Write:** only through the Worker. Each write goes into an append-only change log with the writer, the time and the source.

The 30 YAML files in `registry/` move into the database once. After that, the database is the one source of truth. The YAML files and the schema become the import and export format.

### Tables

| Table | Holds |
|---|---|
| `companies` | Name, website, country, size band, careers boards, review state |
| `evidence` | One cited item: source URL, quote, date found, tier, which signal it supports |
| `signals` | The scored value per company and signal, built from its evidence |
| `roles` | Each role the scout saw: title, URL, function, first seen, last seen, closed date |
| `intake` | Companies and roles waiting for checks |
| `changes` | The append-only log of every write |

The `roles` table gives hiring history, not only today's openings. "Posted 4 data platform roles in 12 months" says more than one open role.

### Evidence tiers

| Tier | Examples | Confidence factor | Who adds it |
|---|---|---|---|
| Filing | SEC filings, state incorporation records, B Lab directory, WARN notices | 1.0 | Fetchers, maintainers |
| Company statement | Charter text, website mission and values pages, annual letters, careers page | 0.5 | Fetchers, AI extraction, anyone by intake |
| Leader statement | A founder essay, a talk, a public LinkedIn post by a leader who speaks for the company | 0.35 | AI extraction, anyone by intake |
| Inferred | A pattern read from several items, such as "funded only by customers" from a pricing page and a founder post | 0.2 | AI extraction, with the items it read cited |

### Founder mission signal

A new signal, `founder_mission`, records what the founders say the company exists to do. Its evidence is founder essays, founding letters, talks and public posts. It suits small companies best, because they often have no filings but have a founder who writes.

The tags form two groups, a controlled list like the 0.1 tags.

**Protection tags** show whether the founder guards the mission:

| Tag | Meaning |
|---|---|
| `states_purpose` | The founder names who the company serves and why |
| `long_term_intent` | The founder commits to a long horizon, such as no plan to sell |
| `people_commitment` | The founder commits to staff, such as avoiding layoffs |
| `customer_funded` | The founder says customers, not investors, fund the company |
| `exit_focus` | The founder talks mostly about a sale or a fast exit. This tag counts against the company. |

**Completeness tags** show how whole the founder's mission is. They follow the five layers in Vishen Lakhiani's *The Buddha and the Badass*:

| Tag | Layer | Meaning |
|---|---|---|
| `founder_values` | Founder values | The founder names their personal values and where they came from |
| `values_trace` | Company values | The company's stated values match the founder's values |
| `world_mission` | World mission | The mission names who it helps beyond customers and investors |
| `bold_goal` | Bold goal | The essay states one concrete, ambitious goal |
| `growth_culture` | Culture | The founder commits to staff growth, safety or autonomy over command and control |

The two groups show separately on the card. A complete mission with no protection is still a weak bet, because profit pressure often overrides stated values. A company with only founder mission evidence keeps the "light" depth label, however many tags it earns.

Each tag cites the essay with an exact quote. The signal scores at the leader statement factor (0.35), so it never outweighs a filing. The match page also shows the founder's quote next to the job seeker's own words from the mission step, so the person judges the fit in plain language.

The confidence factor multiplies a signal's points in the match, the same way `claimed` and stale signals work in 0.1. Stale evidence still counts at half.

Each company gets an **evidence depth** label:

- **Full:** at least one filing-tier signal.
- **Partial:** company statements only.
- **Light:** leader statements or inferred evidence only.

The match page shows the label on every card. The person can hide light companies.

### People in the evidence

- A leader statement keeps the leader's name and role, because they speak for the company in public.
- The database stores no profiles of other employees. It stores no personal data beyond the quote and the link.
- Anyone named in the evidence can ask for removal through the correction process.

## How the scout feeds the database

1. The scout finds a role at a company. If the company is new, the scout sends its name, website, careers board and the role to `POST /api/lodelock/v1/intake`.
2. The Worker checks the intake: the board answers, the website resolves, and the company is not a duplicate.
3. A company that passes gets a record in review state `unreviewed`. Its roles enter the `roles` table.
4. The enrichment job reads the company's own website (about, mission, values, blog). Claude pulls candidate evidence with exact quotes. The job keeps a quote only if it appears word for word on the fetched page.
5. The fetchers look for filings: EDGAR, B Lab and WARN, as in 0.1.
6. A maintainer reviews a company before it loses the `unreviewed` label. Unreviewed companies show in results, with that label.

Each scout run also updates `last_seen` on known roles, and closes roles that left the board.

## Phases

| Phase | Deliverable | Done when |
|---|---|---|
| 0. Target design | Flows, screens, database schema, evidence tiers, intake rules, as a design doc and a clickable mockup | The user approves the design |
| 1. Public database | D1 schema, YAML import, public read API, change log, nightly dump | The match page reads from the database, and the dump rebuilds it |
| 2. Light evidence and company page | Evidence tiers, evidence depth, website extraction, link submissions, `founder_mission` and `automation_stance` signals, the company page with layoff history first | A company with no filings shows a loose score with cited quotes, and its page shows layoff history and automation stance |
| 3. Scout intake | Intake API, checks, the scout's sender, roles history | A scout run adds a new company and its roles without a person's help |
| 4. Profile | Resume and preferences page, search length, local and AI resume reading, job scout export | A user leaves with a profile file and a working job scout `profile.md` |
| 5. Hiring fit | Fit from open roles and roles history, the keyword check of a resume against a role, the "work like yours" warning | Each card shows fitting open roles and recent hiring, and each open role offers a keyword check |
| 6. Attention strategy | Target role, research list, portfolio project, touchpoints over the search length | A user finishes with a plan for one target company |
| 7. Tracker | Touchpoints, reminders, calendar export, applied list for the scout | A user records a touchpoint and gets the next one on a calendar |
| 8. Launch | v0.2.0 on jointlc.org, docs, review backlog cleared | The full flow runs live, from resume to a tracked touchpoint |

### Phase 0: Target design

Design before code. This phase ends with decisions, not features.

Status: drafts ready for approval in [design/job-search.md](design/job-search.md), [design/database.md](design/database.md), [design/formats/](design/formats/) and `web/mockup/`.

Deliverables:

- `docs/design/job-search.md`: the job seeker flow, each screen, empty and error states, and what each AI step sends.
- `docs/design/database.md`: tables, the evidence tiers, the scoring change, intake checks and review states.
- A clickable mockup in `web/mockup/` with fake data, in the real theme.
- Draft formats:
  - `lodelock-profile/1`: resume text, roles, domains, company stage, location, remote, pay floor, rules, strengths, skills.
  - The intake request the scout sends.
  - `lodelock-plan/2`: adds the target role, research list and touchpoints to the 0.1 plan.
- A mapping table between `lodelock-profile/1` and job scout's `profile.md` and `config.toml`.
- Company page sections, in order: header, layoff history, people and automation, founder mission, governance signals, roles, actions.
- The `automation_stance` signal: positions, tags, roles touched, fit rules, and Duolingo as the test case.
- The search length and its effect on mission weights.
- The keyword check of a resume against a role.

Decisions to settle in this phase:

| Decision | Default in this plan |
|---|---|
| Database | Cloudflare D1, with a nightly public dump to GitHub |
| Source of truth | The database. YAML stays as the import and export format. |
| Who writes | The Worker only. Fetchers and the enrichment job hold a write key. Intake is public, rate limited and lands in a queue. |
| Review | Unreviewed companies show with a label. A maintainer review removes the label. |
| LinkedIn evidence | A submitted link plus a quote. Never fetched by code. |
| Confidence factors | 1.0, 0.5, 0.35 and 0.2 by tier, as in the table above |
| Where the job seeker flow lives | In Lodelock, as one flow. The 0.1 pages stay. |
| Resume input | Paste text, or upload `.txt` or `.md`. PDF later. |

Done when: the user walks the mockup from resume to strategy, and approves the schema and tiers.

### Phase 1: Public database

Status: built and tested locally. The live database waits for the setup steps in [database.md](database.md#set-it-up).

- D1 schema and migrations in `worker/db/`.
- `scripts/import-registry.mjs` loads the 30 YAML files. A test checks the import and export round trip.
- Read API: companies, one company with its evidence, roles, and a search by signal.
- The weekly fetchers write to the database through the Worker instead of opening pull requests. Each write goes to `changes`.
- A nightly job publishes the dump. `web/registry.json` becomes a build of the dump, so the page still works offline.
- The correction process now edits the database. Each correction still gets a line in `docs/corrections.md`.

Done when: the match page gives the same ranking from the database as from 0.1's YAML, and a fresh database rebuilds from the dump.

### Phase 2: Light evidence and company page

Scoring:

- Add the tiers, the confidence factors and evidence depth to the scoring in `web/match.js`.
- Add the `founder_mission` signal and its tags to the schema, `docs/signals.md` and the mission questions.
- Add the `automation_stance` signal (signal 14): the product and inside positions, the tags, the roles touched list and the fit rules in [design/database.md](design/database.md#the-automation-stance-signal).
- Add two mission questions: "How much do you trust a founder's own words?" and "How do you feel about a company that replaces people's jobs with AI?"
- Add Duolingo to the registry from the archived memo, read by a maintainer. A test checks that it scores `against` for a person who answers "avoid it".

Evidence:

- Enrichment job: fetch a company's own pages, ask Claude for candidate evidence with quotes, keep only quotes found word for word. The prompt covers founder mission and automation stance. It looks for words such as "replace", "AI employee", "digital worker", "headcount" and "save hires".
- `POST /api/lodelock/v1/evidence`: anyone submits a link and a quote. It enters as unreviewed.
- The match page shows the depth label and a filter.

Company page (`web/company.html` and `web/company.js`):

- **Layoff history, first.** Each layoff in the last 3 years with its size, date, source and fit against the person's "hard year" answer. With none found, it lists every place searched and its date, from the signal's `searched` list and the WARN fetcher's runs. For a company under 100 people, it says that small layoffs need no WARN notice, so a clean record says less.
- **People and automation.** The product and inside positions on the three-step scale, the roles helped and the roles replaced, each with its quote. A later statement that softens a policy shows next to it.
- **Founder mission**, then **governance signals**, then **roles** (Phase 5 fills the roles).

Done when: a small company with no filings shows a light score with a founder mission and each point links to its quote. The company page shows layoff history first, and Duolingo shows "replaces people" inside the company with its sources.

Status: built and tested locally. Enrichment runs by hand through `POST /v1/companies/<id>/enrich` until Phase 3 adds the queue. The Duolingo file uses press reports, so it stays `claimed` until a maintainer reads the archived memo.

### Phase 3: Scout intake

- Intake API and its checks: board answers, website resolves, no duplicate, rate limit.
- In verified-job-scout: a `[lodelock]` config part and a sender that runs after each sweep. It sends new companies and role changes. It sends nothing about the person: no profile, no scores, no applied list.
- Roles history: `first_seen`, `last_seen` and closed dates, and a function tag per role (engineering, product, design, data, research).
- New companies enter the enrichment queue from Phase 2.

Done when: one scout run adds a new company and its roles, and the enrichment job gives it evidence.

Status: built and tested locally. The scout sender lives in verified-job-scout. On a local Worker, a sender run on two live Greenhouse boards merged Duolingo's 61 roles and added GitLab. A second run added Figma with a checked website and queued it. The live enrichment call waits for the deployed database and an approved Claude spend.

### Phase 4: Profile

- `web/profile.html` and `web/profile.js`: resume box, role preferences, rules and strengths.
- A local read pulls skills, titles and years with word lists, in the browser, at no cost.
- An optional Claude read through `POST /api/lodelock/profile`. The page removes email, phone and street lines, and shows what it sends. The Worker stores nothing.
- `schema/profile.schema.json` and tests.
- Export: the profile file, job scout's `profile.md`, and the `[search]`, `location_*` and `[pay]` parts of `config.toml`. Import: a profile file or a job scout `profile.md`.

Done when: the profile round-trips, and job scout runs with the exported files.

Status: built and tested locally. A profile round-trips through job scout's `profile.md`, and job scout's own example profile imports. Job scout ran a dry run on the exported `profile.md` and config parts against GitLab's live board, and kept 4 engineering roles from 246. The AI read is tested with a fake client. No live Claude call ran.

### Phase 5: Hiring fit

- `web/fit.js` scores roles against the profile: title rules, location, pay floor and skills, the same rules as job scout.
- Hiring fit uses open roles and the last 12 months of roles history.
- The match page adds hiring fit next to governance. The person sorts by either one. There is still no single blended score.
- A company with no open role still shows, as "no open role now", because the plan is long term.
- Before it shows a role as open, the Worker checks the live board.
- **Search length.** Searches of 1 or 3 months count mission weights of 1 and 2 at 0.5 or 0.75, sort by hiring fit and show both scores. A 1 month search hides companies with no open role.
- **Work like yours.** If a role the company says it replaces matches the person's function, the card and the company page show a warning. It does not change the score.

Keyword check (a "Check my resume against this role" button on each open role):

- `GET /api/lodelock/v1/roles/<id>/posting` returns the posting text from the company's ATS. The Worker caches it for 6 hours and keeps no personal data.
- The browser scores the resume against the posting with [`@pranavraut033/ats-checker`](https://pranavraut033.github.io/ats-checker/docs) (MIT, no dependencies). The resume never leaves the browser.
- Pin one version and keep a copy in `web/vendor/`. Call it only through a wrapper, `web/keywords.js`, so a Lodelock scorer can replace it.
- The page shows the score, the matched and missing keywords, and an "Add to my skills" link for each missing one.
- The page calls it a "keyword match", because no ATS publishes how it ranks resumes.
- Tests: the wrapper gives the same score for the same input, and a role with an empty posting shows "no basis for a match" in place of a score.

Done when: each card shows fitting open roles with live links and recent hiring, a test proves a closed role drops out, and a keyword check runs on an open role with no network call that carries the resume.

Status: built and tested locally. See [fit.md](fit.md). On a local Worker, the company page read Duolingo's live Greenhouse board, listed 3 fitting roles for a test profile, and ran a keyword check on a live posting. The headline is the share of the posting's keywords found in the resume. The library's own score shows as a second line, because it takes points off for removed contact lines and missing resume sections.

### Phase 6: Attention strategy

The 0.1 plan covers 90 days. This phase grows it into a long plan aimed at one person.

- **Target role.** From the roles history, the plan names the role to reach, for example "the hiring manager for the data platform team".
- **Research list.** Searches that find that person and their public work: company blog, talks, GitHub organization, podcasts, and a LinkedIn search link the job seeker opens.
- **Portfolio project.** A project aimed at a problem the team has stated in public, with the source cited.
- **Touchpoints.** A ladder over the profile's search length (1, 3, 6 or 12 months): follow their work, add something useful, share the project, then one clear ask. Each step has a date window and a reason. Short searches drop the slow steps.
- **Search length tradeoff.** Searches of 1 or 3 months count mission weights of 1 and 2 for less (0.5 or 0.75) and put open roles first. Weight 3 and dealbreakers never drop. The fit page shows both scores. See [design/job-search.md](design/job-search.md#search-length).
- **Message drafts.** Short notes per touchpoint. The fact check from job scout runs on them: a number that is in neither the profile nor a source gets removed.
- The AI draft extends `worker/strategy.js`, and its output schema has no field for a person's name. The template works offline.

Done when: a user finishes with a plan that names a target role, cites each claim and dates each touchpoint.

Status: built and tested locally. See [strategy.md](strategy.md). On a local Worker, the plan page for Duolingo named "Engineering manager" from 12 engineering roles in the roles history, and dated 3 touchpoints for a 1 month search, with the ask in week 2. The AI draft is tested with a fake client. No live Claude call ran.

### Phase 7: Tracker

- Per company: touchpoints done, the next step and its date, and notes. It lives in localStorage and exports as a file.
- A calendar export (`.ics` file) for the next touchpoints.
- Applied roles export to job scout's `state/applied.csv` format.

Done when: a user records a touchpoint, sees the next one move, and imports the dates into a calendar.

Status: built and tested locally. See [tracker.md](tracker.md). In a browser, a step marked done moved the next one up, "Push a week" moved the later steps, and a recorded application exported as `applied.csv`. Job scout's own ledger read that file and blocks the role by its job id. A calendar parser (the Python `icalendar` package) read all 8 events of a 12 month plan.

### Phase 8: Launch

- Release v0.2.0 and update the pinned version on jointlc.org.
- Docs: `docs/database.md`, `docs/evidence.md`, `docs/profile.md`, `docs/fit.md`, and an updated `docs/strategy.md`.
- Clear the review backlog of companies from the scout.

Done when: the full flow runs live on jointlc.org, from resume to a tracked touchpoint.

Status: the code, docs and runbook are ready. See [launch.md](launch.md). The release tag, the jointlc.org change, the database setup and the live check wait for a maintainer.

## Risks

- **Harm to a real company from a loose score.** Light evidence is easy to misread. Each card shows evidence depth, each point links to its quote, and unreviewed companies carry a label.
- **Spam or abuse through intake.** Public intake lands in a queue, passes checks, and stays unreviewed until a maintainer looks.
- **AI quotes that do not exist.** The enrichment job keeps a quote only if it appears word for word on the fetched page.
- **People's data.** The database stores leader statements only, as quote and link, and honors removal requests.
- **Review load.** The scout can add companies faster than a maintainer can review them. Phase 3 caps intake per day, and unreviewed companies still show with a label.
- **Unsupported job boards.** Workday and iCIMS have no simple list call. Phase 5 covers the boards the scout supports, and shows a careers link for the rest.
- **Outreach that feels like spam.** The plan gives value before any ask, and caps asks at one per stage.
- **Cost.** Enrichment, resume reads and strategy drafts are paid Claude calls. Job seeker steps say so before each call. Enrichment has a daily cap.
- **Resume privacy.** The resume stays in the browser. The optional AI read removes contact lines and asks first. The keyword check runs in the browser.
- **A wrong automation reading.** Marketing words such as "AI employee" can overstate what a product does. The signal reads stated intent only, says so on the page, and shows softening statements next to the policy they soften.
- **A small keyword library.** `ats-checker` has one maintainer. The pinned copy and the wrapper keep Lodelock working if the project stops.
- **Keyword match is not an ATS score.** The page names it a keyword match and never claims to predict a real ATS.
