# Design: the job seeker flow

Status: draft for approval (Phase 0 of [plan-job-search.md](../plan-job-search.md)).

The mockup at [web/mockup/index.html](../../web/mockup/index.html) shows every screen below with fake data. Open it with `npm run serve`, then go to `/mockup/`.

## The flow

```
Profile ──> Mission ──> Fit ──> Company ──> Strategy ──> Tracker
(new)       (0.1)       (new)    (new)       (grows)      (new)
```

Each step saves to localStorage, so a person can leave and come back. Each step also exports a file, so a person can move between browsers.

| Step | Page | Reads | Writes to localStorage |
|---|---|---|---|
| Profile | `profile.html` | A resume, a job scout `profile.md` | `lodelock_profile` |
| Mission | `index.html` (0.1) | The `/sit/` map | `lodelock_mission` (0.1) |
| Fit | `match.html` | Profile, mission, the database | Nothing |
| Company | `company.html?id=` | Profile, mission, the database | Nothing |
| Strategy | `plan.html?company=` | Profile, mission, company, roles | `lodelock_plans` |
| Tracker | `tracker.html` | Plans | `lodelock_plans` |

The 0.1 pages keep working without a profile. Then the match page hides the hiring fit column.

## Screens

### 1. Profile

Three parts on one page:

1. **Resume.** A text box for pasted text, plus a file picker for `.txt` and `.md`. Below it, two buttons:
   - "Read it here": the local word-list read. Free, and nothing leaves the browser.
   - "Read it with AI": the Claude read. The page first shows the exact text it sends, with contact lines removed, and a "Send" button.
2. **What I want.** Search length, target titles, functions, levels, domains, company stage, locations, remote, pay floor.
3. **Rules and strengths.** Dealbreaker rules (free text, one per line) and up to five strengths.

The read fills the skills list. Every chip is editable. The person adds, removes and renames chips.

Buttons at the end: "Save and continue", "Download profile", "Export for job scout".

States:

| State | What shows |
|---|---|
| Empty | The resume box with a short example in grey, and "or import a job scout profile.md" |
| Read done | Skills chips, years of work, recent titles, each editable |
| AI read failed | "The AI read did not work. Your profile still works with the local read." |
| Import failed | The schema error in plain words, and the field it came from |

### Search length

The profile asks: "How long can you search before you need a new job?" The answer changes three things: how much the mission weights count, how the fit page sorts, and how long the strategy runs.

| Search length | Mission weight factor | Fit page sorts by | Companies with no open role | Strategy |
|---|---|---|---|---|
| 1 month | 0.5 | Hiring fit | Hidden by default | 3 touchpoints: engage, share, ask. The ask comes in week 2. |
| 3 months | 0.75 | Hiring fit | Shown, below companies with open roles | 4 touchpoints: follow, engage, share, ask |
| 6 months | 1.0 | Governance | Shown | 5 or 6 touchpoints, the full ladder |
| 12 months | 1.0 | Governance | Shown | 6 to 8 touchpoints, with a portfolio project |

Rules:

- The factor multiplies mission weights of 1 and 2 only. A weight of 3 ("matters a lot") never drops. Dealbreakers never drop.
- So a person protects a signal from compromise by giving it weight 3.
- A short search leans on open roles, because there is no time to wait for one.
- A short search also skips the slow steps: `contribute` and `publish` take months.

The fit page says what the short search gives up:

- A banner: "Your 1 month search counts 4 mission signals at half weight. Change the search length to see the full match."
- Each card shows the score at full weights next to the score at the search length's weights, when the two differ.

The person changes the search length on the fit page, without going back to the profile.

### 2. Mission

The 0.1 page, plus one Phase 2 question: "How much do you trust a founder's own words?" It sets the `founder_mission` weight.

### 3. Fit

The 0.1 match page grows two columns per card and a filter bar.

- **Governance:** the 0.1 score from -100 to 100, plus the evidence depth label (full, partial, light).
- **Hiring fit:** open roles that fit the profile, and roles in the same function in the last 12 months. For example: "2 open roles fit, 5 similar roles this year".
- A sort switch: governance or hiring fit. There is no blended score.
- Filters: hide light depth, hide unreviewed, open roles only, remote only.
- An "Unreviewed" label on companies a maintainer has not checked.

States:

| State | What shows |
|---|---|
| No profile | The 0.1 page, and a banner: "Add a profile to see hiring fit" |
| No open role fits | The card stays, with "No open role now" and the 12-month count |
| Database offline | The page falls back to `registry.json`, and the hiring column says "Hiring data is offline" |

### 4. Company

A new page per company. Sections:

1. **Header:** name, website, size band, depth label, review label.
2. **Layoff history:** first, because it is the most direct test of how a company treats its staff. It shows each layoff in the last 3 years, with its size, date and source, and the fit against the person's "hard year" answer. With no layoffs found, it lists every place searched and its date. For a small company, it adds that small layoffs need no WARN notice, so a clean record says less.
3. **People and automation:** where the company sits between "makes work easier" and "replaces people", shown twice: for its product and for its own staff. Under each, the roles it says it helps and the roles it says it replaces, each with a quote. If a replaced role matches the person's own function, a warning says so. See `automation_stance` in [database.md](database.md#the-automation-stance-signal).
4. **Founder mission:** the protection tags as a scored row, and the completeness tags as a 0 to 5 count. Each tag opens its quote, speaker and link. The founder's quote sits beside the person's own words from the mission step.
5. **Governance signals:** the 0.1 evidence panel, with the evidence kind on each source.
6. **Roles:** open roles that fit, then the 12-month history by function and level. Each open role links to its live posting and has a "Check my resume against this role" button. The check runs [`@pranavraut033/ats-checker`](https://pranavraut033.github.io/ats-checker/docs) in the browser and shows a keyword match score, matched and missing keywords, and "Add to my skills" for each missing one. The page calls it a keyword match, not an ATS score.
7. **Actions:** "Make a plan", "Suggest a correction", "Add evidence".

### 5. Strategy

The 0.1 plan page, with three new sections before the 90-day weeks:

1. **Target role.** One role to reach, such as "Engineering manager, data platform". The reason names the roles history: "4 data platform roles in 12 months, 2 open now".
2. **Research list.** Each item is a search the person runs, with a link: the company blog, conference talks, the GitHub organization, podcasts, and a LinkedIn people search for the target role. The plan never names a person.
3. **Touchpoints.** Three to eight steps, over the profile's search length (see [Search length](#search-length)). Each step has a kind, a date window, a reason and a short draft message.

Touchpoint kinds, in the usual order:

| Kind | Example |
|---|---|
| `follow` | Read and follow the team's blog and talks |
| `engage` | Reply to a post with a real point or question |
| `contribute` | Open an issue or pull request on their open source code |
| `publish` | Write up the portfolio project and share it |
| `share` | Send the write-up to the target role, with one line on why it matters to them |
| `ask` | One clear ask: a 20 minute talk, or a referral for an open role |

The plan has at most one `ask` per 90 days.

### 6. Tracker

One row per company in the person's plans:

- Next touchpoint and its date window.
- Done touchpoints, with the date and a note.
- Buttons: "Mark done", "Push a week", "Add to calendar" (`.ics` file), "Export applied list" (job scout `state/applied.csv` format).

## What each AI step sends

| Step | Route | Sends | Never sends |
|---|---|---|---|
| Resume read | `POST /api/lodelock/profile` | Resume text with email, phone, street and URL lines removed | Name line, contact lines |
| Strategy draft | `POST /api/lodelock/strategy` | Profile skills, strengths and target titles, mission own words and weights, the company's public evidence and roles | Resume text, rules, pay floor |
| Keyword check | `GET /api/lodelock/v1/roles/<id>/posting` | Only the role id. The resume stays in the browser. | The resume |
| Enrichment | Server side | The company's public web pages | Anything about a job seeker |

Each button that sends data says so, and says it costs one AI call.

## Data formats

Drafts live in [formats/](formats/). Phase 1 and Phase 4 move them to `schema/`.

| Format | File | Used by |
|---|---|---|
| `lodelock-profile/1` | [formats/profile.schema.json](formats/profile.schema.json) | Profile page, strategy route |
| Intake request | [formats/intake.schema.json](formats/intake.schema.json) | Job scout, intake route |
| `lodelock-plan/2` | [formats/plan.schema.json](formats/plan.schema.json) | Strategy and tracker pages |

Each format has an example file next to it. `test/design.test.mjs` checks that each example passes its schema.

## Profile and job scout mapping

| `lodelock-profile/1` | Job scout `profile.md` | Job scout `config.toml` |
|---|---|---|
| `summary` | "Who I am" | |
| `want.titles` | "What I want", Roles line | `[search] title_include`, one rule per title |
| `want.exclude_titles` | "Rules" | `[search] title_exclude` |
| `want.domains` | "What I want", Domain line | `[discovery] queries` |
| `want.stages` | "What I want", Company line | |
| `want.locations` | "What I want", Location line | `location_include` |
| `want.remote` | "What I want", Location line | `remote_ok` |
| `want.pay_floor` | | `[pay] floor` |
| `search.months` | "What I want", a Search line | `max_age_days`: 7 for 1 month, 14 otherwise |
| `rules` | "Rules" | |
| `strengths` | "Strengths to lead with" | |
| `skills`, `experience` | "Who I am" | |

Import from job scout reads the four `profile.md` headings and maps each one back. Lines it cannot map go into `summary`, so the import never loses text.

## Decisions for approval

| Decision | Default |
|---|---|
| Where the flow lives | In Lodelock, as new pages next to the 0.1 pages |
| Resume input | Pasted text, `.txt` or `.md`. PDF waits for pdf.js in a later phase. |
| Who reads the resume | The local read by default. The AI read only after "Send". |
| Hiring data | The database roles table, checked live before a role shows as open |
| Strategy length | Set by the profile's search length: 1, 3, 6 or 12 months. At most one ask per 90 days. |
| Short searches | Mission weights of 1 and 2 count at 0.5 (1 month) or 0.75 (3 months). Weight 3 and dealbreakers never drop. |
| Who the person reaches | A role, plus searches. Never a name. |
| Automation stance | Signal 14, shown for the product and for the staff, with the roles touched. A match with the person's own function shows a warning but does not change the score. |
| Keyword check | `ats-checker` (MIT), pinned in `web/vendor/`, behind the `web/keywords.js` wrapper |
| Founder mission score | Protection tags score. Completeness tags show but do not score. |
| Company statements | 1.0 once a person verifies them, 0.5 before. See [database.md](database.md). |
