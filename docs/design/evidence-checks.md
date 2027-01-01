# Evidence checks, human review and role alerts

Status: approved design, January 1, 2027. **None of this is built yet.** For what runs today, read [data-sources.md](../data-sources.md), [evidence.md](../evidence.md) and [automation.md](../automation.md).

The goal is to help a person find the right company first, then hear about its new roles. AI finds and tests evidence. People can confirm it. Lodelock does not try to keep a list of every open role.

## User journey

```mermaid
flowchart TD
  start["Sees real companies,<br/>no email needed"] --> choose["Chooses a role and<br/>what matters most"]
  choose --> rank["Lodelock ranks companies<br/>in the browser"]
  rank --> page["Opens a company page,<br/>reads the labels"]
  page --> enough{"Enough evidence<br/>to decide?"}
  enough -- No --> ask["Asks for evidence:<br/>AI checks the sources"]
  ask -- "if blocked or requested" --> person["A reviewer opens the link<br/>and signs the answer"]
  ask --> update["Lodelock updates the label<br/>and emails the answer"]
  person --> update
  update --> enough
  enough -- Yes --> follow["Follows the company,<br/>can opt in to emails"]
  follow --> read["Lodelock reads its job<br/>postings every night"]
  read --> fresh{"Any new roles<br/>that fit?"}
  fresh -- "No, reads again the next night" --> read
  fresh -- Yes --> email["Emails the new roles,<br/>if the person opted in"]
  email --> apply["Opens a role, applies<br/>where it is posted"]
```

A job seeker can continue without a reviewer. The nightly read of a company continues while someone follows it.

## Labels

Lodelock checks four signals for each company: legal purpose, ownership, mission guardian and layoffs. Each signal has its own label, which says who checked it.

| Label | Who did it | What it means | Weight in the score |
|---|---|---|---|
| Not checked | Nobody | No check ran. | None |
| Evidence found | AI only | The quote is on the source page, the source is about this company, and a second AI read agrees. | Half |
| Nothing found | AI only | The AI read every source on the list. The page shows the list and the date. | None |
| Sources disagree | AI only | Two sources or two AI reads conflict. The page shows both. | None |
| Needs a person | AI tried | A source blocks software. The page gives a person the link and says what to look for. | None |
| Human verified | A named reviewer | A person opened the evidence and signed the answer. | Full, limited by source type |

A company is "Human verified" only when a person signs all four signals.

## One AI check

```mermaid
flowchart TD
  job["Takes the next job,<br/>user requests first"] --> right{"Is it the right<br/>company?"}
  right -- No --> stop["Stops: identity is not clear"]
  right -- Yes --> sources["Reads the sources,<br/>strongest first"]
  sources --> text{"Did it find text that<br/>answers the question?"}
  text -- No --> blocked{"Did a source<br/>block software?"}
  blocked -- No --> nothing["Label: Nothing found"]
  blocked -- Yes --> needs["Label: Needs a person"]
  text -- Yes --> exact{"Is the quote on the page,<br/>word for word?"}
  exact -- No --> drop["Drops the answer,<br/>keeps the old label"]
  exact -- Yes --> second{"Does a second AI<br/>read agree?"}
  second -- No --> disagree["Label: Sources disagree"]
  second -- Yes --> found["Label: Evidence found"]
  found --> review["A reviewer reads<br/>the evidence"]
  needs --> open["A reviewer opens the link"]
  review --> human["Label: Human verified"]
  open --> human
```

A quote is the exact text that the AI copies from a page. Three rules apply to every check:

- **A stake is not control.** Venture funding supports "investors hold a stake". It never supports "controlled by".
- **A blocked page is not an empty result.** The signal becomes "Needs a person".
- **No layoff notice does not mean no layoffs.** Small layoffs often need no notice, so the page says "none found in these records".

## Where evidence comes from

| Signal | 1. Official records | 2. Company pages | 3. Web search |
|---|---|---|---|
| Identity, needed first | SEC company number, IRS employer number, or GLEIF (a free global register of legal entities) | Terms and privacy pages | Only if the legal name is still unclear |
| Legal purpose | IRS nonprofit list, ProPublica nonprofit data, charter exhibits in SEC filings, B Lab list | About, legal and terms pages | "[legal name] public benefit corporation" |
| Ownership | SEC proxy statements and 10-K filings, Form 990, Form 5500 (employee ownership plans), GLEIF parent records, the UK register of people with control, the US credit union list | About, investors and governance pages | "who owns [name]", and news of a sale |
| Mission guardian | Charter and bylaw exhibits, trust or foundation filings | Governance, foundation and board pages | "[name] foundation", "golden share", "steward ownership" |
| Layoffs | WARN notices (layoff notices that employers file with a state), SEC 8-K item 2.05 | Newsroom and blog | "[name] layoffs", last 24 months |

Search services find pages. They are never the evidence. Lodelock reads the page itself, obeys `robots.txt` and never gets around a block. Press alone can support "Evidence found", and the page marks it "press only".

### How often

| Item | Regular check | Checked early when |
|---|---|---|
| Legal purpose | Every 12 months | A charter change appears (8-K item 5.03) |
| Ownership | Every 6 months | A change of control (8-K item 5.01), a large new shareholder, or news of a sale |
| Mission guardian | Every 12 months | Ownership or legal purpose changes |
| Layoffs | Weekly against notices, every 3 months in news | A new notice matches the company |
| "Nothing found" on other signals | Every 6 months | A person sends a link |
| Cited pages | Every month, to confirm the quote is still there | The quote is gone |
| Human signature | Every 12 months | The evidence behind it changes |

If nobody runs a recheck, the page shows the date of the last check.

## Human review

A reviewer signs in, opens a company, reads the quote at its source, and signs one signal at a time.

- Only a signed-in reviewer can create a human check.
- There is no "approve all".
- A signature belongs to the exact evidence shown. If the evidence changes, the label becomes "Evidence changed since review".
- The reviewer confirms that they do not work for or invest in the company.
- AI can flag new evidence. It cannot replace a person's answer.

**When a source blocks software,** the company page shows the link, the legal name to search for and one question. The person opens the link in their own browser and picks "It says this", "Nothing there" or "I could not open it". "It says this" needs the exact words and the address of the record. Any signed-in person can do this, but the score changes only after a reviewer confirms it.

## Role alerts

Lodelock reads only the companies that someone follows, wherever each company posts its jobs.

| Where the company posts | How Lodelock reads it |
|---|---|
| A supported job system | It reads the full list. |
| Its own careers page | It compares the job titles and links with the last read. |
| Another public job site | It reads the company's page there, if the site allows software. |
| A site that blocks software | It looks for public copies and marks them "found by search, may be closed". If it finds none, the page says that Lodelock cannot watch this company's jobs, and shows the link. |

- The first read shows the open roles. It does not email them as new.
- A failed read never counts as "no new roles". The page shows the date of the last good read.
- The email is weekly, opt-in, and sent only when a followed company posts a new role that fits.

## System

```mermaid
flowchart LR
  subgraph sources["Public sources"]
    records["SEC filings, WARN notices,<br/>IRS and ProPublica, GLEIF,<br/>UK register, US credit unions"]
    lists["Form 5500 and B Lab lists,<br/>downloaded by a person"]
    company["Company pages"]
    search["Search services,<br/>to find pages only"]
    jobs["Job postings"]
  end
  subgraph actions["GitHub Actions"]
    direction LR
    checker["Evidence checker, hourly"]
    matcher["Record matcher, weekly"]
    cited["Cited page check, daily"]
    roles["Followed roles, nightly"]
    backup["Backup, nightly"]
  end
  subgraph cloudflare["Cloudflare"]
    api["Worker API"]
    db[("D1 database")]
  end
  claude["Claude"]
  contributor["Contributor's computer"]
  site["Website: matches the<br/>private profile here"]
  sources --> actions
  actions <-- "evidence checker:<br/>pages in, quotes out" --> claude
  actions <-- "work, results" --> api
  contributor -- "checks" --> api
  api <--> db
  api <-- "pages, requests, reviews" --> site
  jobs -. "live read, when a person asks" .-> api
```

## Data

```mermaid
erDiagram
  companies ||--o{ checks : has
  companies ||--o{ company_follows : "followed in"
  accounts ||--o{ company_follows : keeps
  accounts ||--o{ check_requests : asks
  check_requests }o--|| check_queue : "joins"
  check_queue ||--o{ checks : produces
  checks }o--o{ source_reads : cites
```

| Table | Holds |
|---|---|
| `checks` (new, add-only) | Company, signal, answer, label, evidence, sources tried, who or what checked it, date and next check date. A reviewer's signature is also a row here. |
| `check_queue` (new) | Company, signal, reason, priority, state and a lease, which stops two jobs taking the same work |
| `check_requests` (new) | Account, company, signal, link and a private question |
| `source_reads` (new) | Page link, date, result and a fingerprint of the text, so an unchanged page needs no AI |
| `company_follows` (new) | Account, company and email choice. It stores role filters only if the person opts in to emails. |

A private question never appears in the public change log or in job logs.

## Contributor checks

A contributor will run the same check from a copy of this repository, on their own Claude account or API key. Lodelock never asks for, sees or stores that key or sign-in.

1. The contributor runs one command, and the result goes to the [shared registry](../../CONTRIBUTING.md#one-registry).
2. Lodelock reads the page again and confirms the quote, with no AI.
3. The answer shows as "Reported by a contributor" and changes no score.
4. It becomes "Evidence found" when a check by a different person agrees, or when a reviewer confirms it.

Today, `npm run contribute` sends a quote, a new company or a correction.
