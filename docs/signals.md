# Signal guide

A signal is one public fact about how a company protects its mission. Each company file in `registry/` holds up to fourteen signals. The schema in `schema/company.schema.json` enforces the names and the evidence rules.

The names follow Eric Ries's book *Incorruptible* where the book names an idea. Our book terms come from reviews and summaries until a contributor checks them against the book itself.

## Status

Every signal has a status.

| Status | Meaning | Evidence rule |
|---|---|---|
| `verified` | A contributor read a primary or company source that says this | At least one source of kind `primary` or `company` |
| `verified` also accepts a `leader` source | | |
| `claimed` | Only secondary sources say this, or nobody has read the source in full | At least one source |
| `extracted` | The enrichment job found it on the company's own pages. No maintainer has read it yet | At least one source, with a quote found word for word on the page |
| `unknown` | Someone looked and found nothing | A `searched` list of where they looked |

A missing signal means nobody has looked yet. `unknown` is different: it records a search that found nothing.

## Source kinds

- `primary`: a filing, a charter, a court record or a regulator record.
- `company`: the company's own words, such as its website, press releases or annual report.
- `leader`: a founder or leader speaking for the company, such as an essay, a talk or a public post. Needs `speaker`, the name and role.
- `secondary`: press, reviews, book summaries and databases.
- `inferred`: a conclusion drawn from two or more other sources. Needs `derived_from`, their URLs, and no `url` of its own.

The best source kind behind a signal caps how much it counts:

| Kind | Most it counts |
|---|---|
| `primary`, `company` | 1 |
| `secondary` | 0.5 |
| `leader` | 0.35 |
| `inferred` | 0.2 |

The status sets a second cap: `verified` 1, `claimed` and `extracted` 0.5. The lower cap wins.

A company's evidence depth comes from its best source: `full` with any `primary` source, `partial` with a `company` source, `light` with only other kinds, `none` with no sources.

A company file can set `review: unreviewed` when no maintainer has checked it. The match page labels it.

Quote the exact words that support the claim in `quote` when you can.

## The fourteen signals

| Key | Question it answers | Book term | Typical primary source |
|---|---|---|---|
| `legal_purpose` | Does the charter bind the board to a public purpose? | Public benefit corporation | Certificate of incorporation, state registry |
| `b_corp` | Does B Lab certify the company? | | B Lab directory |
| `ownership` | Who owns the company? | Spiritual holding company, industrial foundation | Annual report, foundation filings, Form 5500 |
| `mission_guardian` | Does a person or body with real power protect the mission? | Mission guardian | Trust deed, bylaws, proxy statement |
| `founder_control` | Do founders hold voting control or lead the company? | Founder control, founder preferred shares | Charter, S-1, proxy statement |
| `governance_fortress` | Do charter terms block a hostile sale or an activist? | Governance fortress | Charter, bylaws |
| `mission_drive` | Does the business earn money only by serving the mission? | Mission drive | Business model in filings or annual report |
| `market_pressure` | How exposed is the company to short-term investors? | Financial gravity | Listing, earnings calls, investor list |
| `layoffs` | Which layoffs happened, how large, and when? | | State WARN notices, company statements |
| `capital_allocation` | Does the company favor buybacks or investment? What does executive pay reward? | | Proxy statement (DEF 14A), 10-K |
| `customer_outcomes` | How do customers fare, per regulators and ratings? | | Regulator actions, quality ratings |
| `director_oath` | Do directors take a public oath to the mission? | Director's oath | Company governance page |
| `founder_mission` | What do the founders say the company exists to do? | | Founder essays, founding letters, talks |
| `automation_stance` | Does the company use AI to make work easier, or to replace people? | | CEO memos, product pages, careers pages, press |

## Writing a value

`value` is a short answer in plain words, such as `public benefit corporation`, `foundation-owned` or `not found`. Put the detail in `summary`. Put the next research step in `open_questions`.

## Tags

`tags` holds the controlled words the match step reads. The schema allows only the words below. Leave tags out when the status is `unknown`.

| Signal | Allowed tags |
|---|---|
| `legal_purpose` | `benefit_corp`, `nonprofit`, `none` |
| `b_corp` | `certified`, `former`, `none` |
| `ownership` | `foundation`, `employees`, `cooperative`, `founders`, `family`, `public`, `venture`, `parent` (the owner type with control comes first) |
| `mission_guardian` | `present`, `weak`, `disputed`, `none` |
| `founder_control` | `control`, `leads`, `none` |
| `governance_fortress` | `strong`, `some`, `none` |
| `mission_drive` | `present`, `none` |
| `market_pressure` | `low`, `medium`, `high`, plus `activist_on_board` |
| `capital_allocation` | `reinvest`, `balanced`, `returns` |
| `customer_outcomes` | `none_found`, `recall`, `warning`, `penalty` |
| `director_oath` | `present`, `none` |
| `founder_mission` | Protection, scored: `states_purpose`, `long_term_intent`, `people_commitment`, `customer_funded`, `exit_focus`. Completeness, shown only: `founder_values`, `values_trace`, `world_mission`, `bold_goal`, `growth_culture` |

`automation_stance` has no top-level tags. It has two places, each with `tags` and optional `helps` and `replaces` role lists:

- `product`, what the product does to its customers' workers: `augments_workers`, `human_in_loop`, `replaces_roles`, `sells_headcount_cuts`, `no_worker_impact`.
- `inside`, what the company does with its own staff: `retrains_staff`, `ai_hiring_freeze`, `ai_layoffs`, `replaces_contractors`, `ai_first_policy`.

Roles: `customer_support`, `sales_development`, `recruiting`, `data_entry`, `bookkeeping`, `writing`, `translation`, `design`, `software_engineering`, `qa_testing`, `paralegal`, `clinical_documentation`, `call_center`, `driving`, `warehouse`, `other`.

A later statement that softens a policy goes in `counter`, with its own `summary` and `sources`. It shows next to the policy and does not change the score. `registry/duolingo.yaml` is the worked example.

`layoffs` has no tags. The match reads its events. If a layoff happened at a related entity that the file does not describe, such as a parent foundation, set `entity` on the event. The match then shows the event but does not score it.

A `layoffs` signal with no events and a status of `verified` or `claimed` needs `sources`, such as the company's own no-layoff statement.

## Neutral words

Lodelock reports facts. It never calls a company good or bad. Write "CMS fined the company $18,668 for overcharges in 2022", not "the company cheats members".
