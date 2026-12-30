# Plan: a full seed of tech employers

The match page needs companies that hire engineers and protect their mission. Today it ranks 25 reviewed companies, and most of them are consumer brands. This plan adds about 50 tech employers with a protective structure, so a technical job seeker gets real matches.

## Where things stand

- The registry holds 32 company files ([seed-list.md](seed-list.md)). GitLab is the only reviewed company with fitting engineering roles.
- The scout added 537 unreviewed companies. Most are venture-backed startups with no evidence yet. The free checks run on them after the database read limit resets.
- Enrichment fills only `founder_mission` and `automation_stance`. A governance read is not built. This plan uses maintainer research, not AI calls, so it costs no API fees.

## What makes a company fit

A company joins the seed if all three are true:

1. It hires software, data, product or research staff in the US, or remotely.
2. It has at least one protective structure: a public benefit charter, B Corp certification, an owner that is a nonprofit, a foundation, a trust, its members or its employees, a steward share, or a Long-Term Stock Exchange listing.
3. A public source states that structure. A lead in the table below is a starting point, not a claim.

A few contrasts stay in the seed on purpose (Etsy today). A contrast shows what a lost protection looks like.

## Job boards

A seed company shows open roles only when its job board answers a public API: Greenhouse, Ashby, Lever, Workable or SmartRecruiters. Many large employers use Workday, which the Worker cannot list without a sender key. Phase 0 records the board for each candidate. A company with no readable board still joins the seed, but the plan marks it, and the match page shows it with no roles.

## Candidates

Every row is a lead to check. Nothing here is verified until a company file cites its sources.

### Public benefit corporations and B Corps

| Company | Lead to check |
|---|---|
| Coursera | Public benefit corporation, public company |
| Veeva Systems | Became a public benefit corporation in 2021 |
| Planet Labs | Public benefit corporation, public company |
| Bluesky Social | Public benefit corporation |
| Posit | Public benefit corporation and B Corp |
| Change.org | Public benefit corporation, B Corp |
| Kagi | Public benefit corporation |
| Amalgamated Bank | Public benefit corporation and B Corp, a bank with a technology staff |
| Benevity | B Corp, Canada |
| Fairphone | B Corp, the Netherlands |
| Sendle | B Corp, Australia |

### Run by a nonprofit

| Company | Lead to check |
|---|---|
| Wikimedia Foundation | Nonprofit that runs Wikipedia |
| Internet Security Research Group | Nonprofit that runs Let's Encrypt |
| The Tor Project | Nonprofit |
| Internet Archive | Nonprofit library |
| The Linux Foundation | Nonprofit trade association |
| Khan Academy | Nonprofit |
| Code for America | Nonprofit |
| Allen Institute for AI | Nonprofit research institute |
| MITRE | Nonprofit that runs federal research centers |
| SRI International | Nonprofit research institute |
| Battelle | Nonprofit research trust |
| Ghost | Owned by the Ghost Foundation, a nonprofit |
| Proton | Proton Foundation holds a majority stake |
| ProPublica | Nonprofit newsroom with an engineering team |

### Owned by members or employees

| Company | Lead to check |
|---|---|
| USAA | Reciprocal insurer owned by its members |
| Navy Federal Credit Union | Credit union owned by its members |
| Northwestern Mutual | Mutual insurer owned by its policy owners |
| State Farm | Mutual insurer |
| Burns & McDonnell | Employee-owned engineering firm |
| Black & Veatch | Employee-owned engineering firm |
| HDR | Employee-owned engineering firm |
| Kiewit | Employee-owned |
| Fastmail | Bought back by its staff |

### Owned by a foundation or a trust, outside the US

| Company | Lead to check |
|---|---|
| Ecosia | Steward-owned through a Purpose Foundation share |
| Raspberry Pi | Raspberry Pi Foundation is the largest shareholder |
| Tata Consultancy Services | Tata Trusts hold most of Tata Sons |
| Bertelsmann | Bertelsmann Stiftung holds most of the capital |
| ZF Friedrichshafen | Zeppelin Foundation ownership |
| Schott | Carl Zeiss Foundation ownership |
| Danfoss | Foundation and family ownership |
| Demant | Oticon Foundation holds control |

### Held by founders with no outside investors

These do not protect the mission by structure. They answer a different question: a person wary of venture owners asks for companies with no investor pressure.

| Company | Lead to check |
|---|---|
| Epic Systems | Private, founder-held, no outside investors |
| SAS Institute | Private, founder-held |
| 37signals | Private, founder-held |

That is 45 candidates, after phase 0 dropped Mondragon. With the 32 files today, the seed reaches 77.

## How each file is made

- Copy [registry/devoted-health.yaml](../registry/devoted-health.yaml) to `registry/<id>.yaml`.
- Fill at least these signals: `legal_purpose`, `b_corp`, `ownership`, `founder_control`, `mission_guardian` and `market_pressure`. Fill others when a source turns up.
- Each value cites a source with a quote. A primary or company source gives `verified`. A secondary source gives `claimed`. A search with no result gives `unknown` with a `searched` list.
- Set `country` and `last_reviewed`. A file with country `XX` fails review.
- Record the job board in the company's intake row, not in the file.
- Run `npm test` and `node scripts/validate.mjs` before the PR.
- Run `node scripts/free-checks.mjs --only=bcorp,pbc,warn --dry-run` for the new ids, and copy any new evidence into the files.

## Phases

Each company file is its own pull request. After each merge, the maintainer loads the files with `node scripts/import-registry.mjs` and checks the database read and write counts the next day.

### Phase 0: boards and order

- For each candidate, find the careers page and the board type. Record it in a table in this plan.
- Drop a candidate that hires no technical staff.
- Put candidates with a readable board first in each phase.

Status: done, 2026-12-30. A phase is a group of pull requests, one for each company file. The check read each board's public API and each careers page. "Tech roles" counts open titles with words such as engineer, data, product, designer or research. It is a rough count from titles, not a review of each posting.

| Company | Phase | Board | Readable | Open roles | Tech roles |
|---|---|---|---|---|---|
| Veeva Systems | 1 | Lever `veeva` | yes | 869 | 264 |
| Planet Labs | 1 | Greenhouse `planetlabs` | yes | 115 | 59 |
| Benevity | 1 | Ashby `benevity` | yes | 25 | 8 |
| Change.org | 1 | Ashby `change` | yes | 5 | 1 |
| Posit | 1 | Greenhouse `rstudio` | yes | 3 | 1 |
| Coursera | 1 | Greenhouse, board name not found | not yet | | |
| Fairphone | 1 | Workable `fairphone` | yes | 0 | 0 |
| Bluesky Social | 1 | Gem | no | | |
| Kagi | 1 | Own page | no | | |
| Amalgamated Bank | 1 | Own page | no | | |
| Sendle | 1 | Careers page not found | no | | |
| Proton | 2 | Greenhouse `proton` | yes | 44 | 39 |
| Allen Institute for AI | 2 | Greenhouse `thealleninstitute` | yes | 21 | 14 |
| Wikimedia Foundation | 2 | Greenhouse `wikimedia` | yes | 17 | 7 |
| Code for America | 2 | Greenhouse `codeforamerica` | yes | 7 | 5 |
| Khan Academy | 2 | Greenhouse `khanacademy` | yes | 5 | 2 |
| ProPublica | 2 | Greenhouse `propublica` | yes | 7 | 0 |
| Ghost | 2 | Homerun | no | | |
| MITRE | 2 | Workday | no | | |
| Battelle | 2 | Phenom | no | | |
| SRI International | 2 | Careers page did not answer | no | | |
| Internet Security Research Group | 2 | Own page | no | | |
| The Tor Project | 2 | Own page | no | | |
| Internet Archive | 2 | Own page | no | | |
| The Linux Foundation | 2 | Own page | no | | |
| Northwestern Mutual | 3 | SmartRecruiters `northwesternmutual` | yes | 69 | 35 |
| Fastmail | 3 | Workable `fastmail-1` | yes | not counted | |
| USAA | 3 | Workday | no | | |
| Navy Federal Credit Union | 3 | Oracle | no | | |
| HDR | 3 | Taleo | no | | |
| State Farm | 3 | Careers page did not answer | no | | |
| Burns & McDonnell | 3 | Not found | no | | |
| Black & Veatch | 3 | Not found | no | | |
| Kiewit | 3 | Not found | no | | |
| Raspberry Pi | 4 | Workable, board name not found | not yet | | |
| ZF Friedrichshafen | 4 | SuccessFactors | no | | |
| Ecosia | 4 | Careers page did not answer | no | | |
| Tata Consultancy Services | 4 | Own page | no | | |
| Bertelsmann | 4 | Not found | no | | |
| Schott | 4 | Not found | no | | |
| Danfoss | 4 | Careers page refused the check | no | | |
| Demant | 4 | Careers page not found | no | | |
| Epic Systems | 5 | Avature | no | | |
| SAS Institute | 5 | iCIMS | no | | |
| 37signals | 5 | Own page | no | | |

What the check found:

- 15 candidates have a readable board, and 12 of them list technical roles now.
- Four early matches named a different company with the same board name: Greenhouse `tcs`, Greenhouse `sas`, Greenhouse and Ashby `ghost`, and Ashby `archive`. Each company file must name its board by hand.
- Workable slowed the check after many misses, so the Fastmail count and the Raspberry Pi and Coursera board names wait for a second pass.
- Mondragon is dropped. It is a federation of cooperatives, not one employer, and its careers page is gone. The seed now has 45 candidates.
- No candidate is dropped for a lack of technical staff. ProPublica lists no technical role today, so it goes last in phase 2.
- Most employers in phases 3 to 5 use Workday, Taleo, Oracle or another closed system. Their files still add governance evidence, but the match page shows them with no roles.


### Phase 1: public benefit corporations and B Corps (11 companies)

Public companies come first, because their filings give primary sources.

### Phase 2: run by a nonprofit (14 companies)

Most of these publish their form 990 (a nonprofit's annual tax return), which gives ownership and pay from a primary source.

### Phase 3: owned by members or employees (9 companies)

The ownership source is the company's own page, a state insurance filing or an ESOP disclosure (a plan that gives employees shares).

### Phase 4: foundation or trust owners outside the US (8 companies)

Annual reports give the owner and the voting split. `layoffs` stays `unknown` where no WARN notice exists.

### Phase 5: founder-held companies, and the measure (3 companies)

- Add the three founder-held companies.
- Update [seed-list.md](seed-list.md) with every new row.
- Run the end-to-end test with a technical profile again. The seed passes if the match page shows at least 15 reviewed tech employers with open engineering roles, each with evidence for at least 5 of the 14 signals.

## Time and cost

- No AI fees. Database writes for 45 companies are a few thousand, far under the free limit.
- The cost is research time. The Devoted Health trial is the only measure so far. Phase 1 measures the time per file, and the plan updates the later phases from it.
- Research help in a Claude Code session uses web search, not the Lodelock API key. A maintainer still checks every quote before the merge.

## Out of scope

- The governance enrichment (an AI read of filings). It waits until the seed shows which signals need it most.
- Scores paid for by an employer. Lodelock never takes money to change a score.
