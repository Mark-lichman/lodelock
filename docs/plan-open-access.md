# Plan: open access without a shared bill

Lodelock stays open source, and nobody's AI calls run on the maintainer's bill unless they pay for them.

## Where things stand

- The repository is public under MIT. The company data is CC BY 4.0 ([LICENSE-DATA](../LICENSE-DATA)). Anyone can clone, fork or open a pull request ([CONTRIBUTING.md](../CONTRIBUTING.md)).
- Everything except three steps runs free: the mission, the match, hiring fit, the keyword check, the template plan, the tracker and the free governance checks ([evidence.md](evidence.md#free-checks)).
- The three paid steps call Claude: the resume read, the plan draft and enrichment. Today they run on the jointlc.org key.

## Three ways to use the paid steps

| Way | Who pays | The key goes to | Status |
|---|---|---|---|
| Clone and run it | You | Your own Worker | Works today (`.dev.vars`) |
| Your key in the browser | You | Anthropic only, from your browser | Phases 1 and 2 |
| Search pass on jointlc.org | You, $5 for 90 days | Nowhere: the site's key | Phase 4, built, off until the CRM is set up |

Once phase 1 ships, the jointlc.org key serves only search pass holders. Members keep every free step.

The screens for all three ways are in [design/open-access.md](design/open-access.md).

## The search pass

One product: **$5 for 90 days**, bought in the community CRM. It covers the AI steps up to a cap of about 3 full searches. No credits and no balances. [design/open-access.md](design/open-access.md#the-search-pass) has the caps and the screens.

Costs come from each call's input size and output cap on Claude Opus 5.5 ($4 per million input tokens, $20 per million output tokens). Phase 3 measures the real numbers before the pass goes on sale.

| Step | Tokens in, out (estimate) | Cost to run | Cap in a pass |
|---|---|---|---|
| Resume read | 4,000 in, 2,000 out | $0.06 | 3 |
| Plan draft | 6,000 in, 6,000 out | $0.14 | 9 |
| Enrich one company | 12,000 in, 3,000 out | $0.11 | 30 |

- A typical search uses 1 resume read, 3 plan drafts and 10 enrichments: about $1.57 to run.
- Stripe keeps about $0.45 of each $5 pass. A typical buyer leaves $2 to $3. A buyer who uses every step costs about $0.20 more than the pass brings in.
- Why a pass, not credits: one payment and two fields per member, against a ledger, per-call charges and refunds. People also dislike balances that expire.
- Cloudflare's free plan covers the site itself. If traffic needs the $5 a month Workers plan, that cost goes into the price too.

## Phases

### Phase 0: open source hygiene

Status: done. SECURITY.md also says how each kind of key is kept. The README lists the three ways.

- Add `SECURITY.md`: how to report a problem, and how Lodelock treats keys.
- Add `CODE_OF_CONDUCT.md` (Contributor Covenant).
- README: say which steps are free and which need a key.

### Phase 1: your key in the browser, for the resume read and the plan draft

Status: built. `web/ai.js` holds both steps for the Worker and the browser. `web/anthropic.js` calls Anthropic with the person's key. `web/ai-choice.js` shows the chooser and the key box. The Worker answers `GET /api/lodelock/ai`, and `SITE_KEY_AI=off` turns the site key off for these two steps.

- Move each prompt, schema and response check from `worker/profile.js` and `worker/strategy.js` into `web/`, so the Worker and the browser share one copy.
- A "Your Anthropic key" box on the profile and plan pages. It keeps the key in this tab only (`sessionStorage`), unless the person ticks "Remember on this device".
- The browser calls `api.anthropic.com` directly with the `anthropic-dangerous-direct-browser-access` header. The key never reaches a Lodelock server.
- With no key and no pass, the AI buttons explain the choice: add a key, get a search pass, or use the free version.
- jointlc.org stops serving AI calls on its own key.

### Phase 2: your key for enrichment

Status: built. The company page shows "Check with AI" when a record lacks the founders' mission or the stance on AI and jobs. The Worker keeps the pages it read for one day in `page_reads`, and checks each quote against them. Quotes from a person's key go in as `key:` rows, at most 20 waiting per company.

- The browser cannot read company sites itself, because browsers block cross-site reads. A new free route, `GET /v1/companies/<id>/pages`, returns the page text the Worker read, within `robots.txt`.
- The browser sends those pages to Claude with the person's key.
- It posts the candidates to `POST /v1/companies/<id>/candidates`. The Worker keeps only quotes it finds word for word in the pages it read, as enrichment does now. So a key holder cannot add evidence that is not on the page.

### Phase 3: measure real costs

Status: built. `web/costs.js` holds the prices, the summary and the cap rule. Every call logs one `ai_usage` row (migration 0008): the cron enrichment and the site key from the Worker, and a person's own key from the browser through `POST /v1/usage`. `GET /v1/usage` returns the median and 90th percentile per step and the caps they allow. `node scripts/costs.mjs <site>` prints them. The caps above stay estimates until real calls come in.

- Log each paid call's `usage` token counts and model, with no text from the request or the reply.
- Set the pass caps from the median and the 90th percentile cost of each step, so a full pass stays near $5 of cost.

### Phase 4: the search pass

Status: built, off until set up. `worker/pass.js` signs members in with a one-time link that the CRM emails, reads the pass from the CRM and checks the caps. `account.html` shows the pass and what is left. The chooser offers the pass, and enrichment runs on it through `POST /api/lodelock/enrich`. [search-pass.md](search-pass.md) has the settings and the CRM setup. The CRM answer is tested against a fake only.

- A GoHighLevel product and payment page, $5 with $10 and $20 supporter options, charged through Stripe.
- A CRM workflow on a successful payment tags the contact `lodelock-pass` and sets `lodelock_pass_until` to 90 days later.
- At sign-in, the Worker reads that contact by email through the CRM API and keeps the date in D1. No webhook into the Worker, so no payment code in Lodelock.
- The Worker counts AI steps per member in D1 and falls back to the free version at the cap or the end date.
- Needs before it starts: the GoHighLevel plan with API access, the refund rule and sales tax.
- Wave stays for the books, not for taking payments.

## Done when

- A person runs every step without the maintainer's key: clone, own key in the browser, or a search pass.
- The jointlc.org key serves only paid calls.
