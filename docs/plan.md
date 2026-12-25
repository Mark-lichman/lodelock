# Lodelock plan

Lodelock helps technical job seekers find companies whose governance protects their mission. It favors companies that avoid layoffs and serve customers and staff ahead of short-term pressure from stock markets and investors.

The idea draws on Eric Ries's book *Incorruptible*: a mission lasts only if the company's legal and ownership structure protects it. Lodelock makes that structure visible, cites a public source for every claim, and turns the result into a job search plan.

## Who it is for

Experienced engineers, designers, product managers and researchers who want to choose their next employer on purpose.

## The three steps

1. **Mission.** Lodelock reads the map that the "Where would you sit?" tool at [jointlc.org/sit/](https://jointlc.org/sit/) saves in the browser. That map covers what you love, what you are good at, what the world needs and what pays. Lodelock then asks about governance values: tolerance for layoffs, preferred ownership type, and how much investor pressure you accept. Without a saved map, Lodelock asks a short set of mission questions itself.
2. **Match.** Lodelock checks the roles on your map against the registry (the public, cited list of company governance signals in this repo). It ranks companies and shows the evidence behind each signal. It never gives a single score that hides the tradeoffs. You set the weight of each signal.
3. **Strategy.** For each company you pick, Lodelock drafts a 90-day plan: skill gaps, a portfolio project that serves both your mission and the company's, and an outreach plan. Live job links can come from [verified-job-scout](https://github.com/Mark-lichman/verified-job-scout).

## Governance signals

The signal names follow *Incorruptible* where the book names a signal. The first version covers US companies. The schema leaves room for other countries.

| Signal | What it shows | Where to verify it |
|---|---|---|
| Public benefit corporation (a legal form that binds the board to a stated purpose) | The board must weigh purpose, not only profit | State incorporation filings, certificate of incorporation |
| Certified B Corp | A third party audits the company's impact | B Lab public directory |
| Steward or foundation ownership | Nobody can sell control for profit | Annual reports, trust and foundation filings |
| Employee ownership (ESOP, a plan that gives workers company stock) | Workers share in long-term value | Department of Labor Form 5500 filings |
| Mission lock in the charter | The purpose survives a sale or a new board | Charter, S-1, proxy statement |
| No quarterly guidance, or a long-term listing | Short-term traders have less pull | Earnings calls, 10-K, LTSE listing |
| Layoff history | Whether the company protects jobs in hard years | State WARN notices (legally required layoff notices), news archives |
| Pay and capital choices | Stock buybacks versus investment, and whether executive pay rewards the long term | Proxy statement (DEF 14A), 10-K |

## Product shape

- **Registry.** One YAML file per company under `registry/`. Each signal holds a source URL, the date it was checked and a status: `verified`, `claimed` or `stale`. Contributors add companies by pull request. CI rejects any signal without a source.
- **Page.** `web/index.html` with inline CSS, plus `web/mission.js`, a plain ES module the tests also load. It needs no build step and no account. Answers stay in the browser.
- **Worker.** A Cloudflare Worker serves `/api/lodelock/*` and calls the Claude API for matching help and strategy drafts. The page works without the Worker, but it then skips the AI steps.
- **Fetchers.** Scripts pull filings from SEC EDGAR (the SEC's free public filing database), B Lab listings and state WARN data. They mark old entries `stale`.

## Two homes

- **This public repo** holds the registry, the schema, the scoring code, a plain standalone page and the Worker routes.
- **jointlc.org/lodelock/** serves the same tool in The Learning Collective's look. The jointlc.org build copies a pinned Lodelock release. The code and prompts for `/sit/` stay in the jointlc.org repo. Lodelock reads only the map that `/sit/` saves.

## Phases

| Phase | Deliverable | Done when |
|---|---|---|
| 0. Foundations | Licenses, registry schema, signal guide, contribution guide | CI validates a sample company file |
| 1. Registry seed | 30 companies with cited signals | Every signal links to a source |
| 2. Mission step | Reads the `/sit/` map, adds the governance values questions | A user can export a mission file |
| 3. Match | Ranked company list with the evidence for each signal | Each rank shows its evidence |
| 4. Evidence automation | EDGAR, B Lab and WARN fetchers, stale checks ([docs/automation.md](automation.md)) | A weekly CI job opens update pull requests |
| 5. Strategy | Skill gaps, portfolio project ideas and outreach plan per company ([docs/strategy.md](strategy.md)) | A user finishes with a 90-day plan |
| 6. Launch | Live at jointlc.org/lodelock/, correction process ([docs/corrections.md](corrections.md)), docs | An outside pull request merges |

## Risks

- **Accuracy.** A wrong claim can harm a real company. Every claim cites a source, uses neutral words, and has a public correction process.
- **Data terms.** Some review and layoff sites limit reuse. Lodelock uses public records first.
- **US-only law.** Public benefit corporations and WARN notices are US concepts. The schema keeps the country on every signal.
- **Score bias.** One score hides tradeoffs. Lodelock shows each signal and lets the user set the weights.

## Licenses

- Code: MIT, see [LICENSE](../LICENSE).
- Registry data: CC BY 4.0, see [LICENSE-DATA](../LICENSE-DATA).
