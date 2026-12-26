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
| Credits on jointlc.org | You, at cost plus 50% | Nowhere: the site's key | Phase 4, later |

Once phase 1 ships, the jointlc.org key serves only paid credits. Members keep every free step.

## Estimated prices for credits

These come from each call's input size and output cap on Claude Opus 5.5 ($4 per million input tokens, $20 per million output tokens). Phase 3 measures the real numbers before any price goes live.

| Step | Tokens in, out (estimate) | Cost to run | Price at cost + 50% | Price with card fees |
|---|---|---|---|---|
| Resume read | 4,000 in, 2,000 out | $0.06 | $0.08 | $0.09 |
| Plan draft | 6,000 in, 6,000 out | $0.14 | $0.22 | $0.24 |
| Enrich one company | 12,000 in, 3,000 out | $0.11 | $0.16 | $0.18 |

- "With card fees" adds the card processor's 2.9% plus $0.30 on a $5 credit pack, which is about 9% of the pack.
- A typical search uses 1 resume read, 3 plan drafts and 10 enrichments: about $1.57 to run, $2.35 at cost plus 50%, and $2.58 with fees.
- Cloudflare's free plan covers the site itself. If traffic needs the $5 a month Workers plan, that cost goes into the price too.

## Phases

### Phase 0: open source hygiene

- Add `SECURITY.md`: how to report a problem, and how Lodelock treats keys.
- Add `CODE_OF_CONDUCT.md` (Contributor Covenant).
- README: say which steps are free and which need a key.

### Phase 1: your key in the browser, for the resume read and the plan draft

- Move each prompt, schema and response check from `worker/profile.js` and `worker/strategy.js` into `web/`, so the Worker and the browser share one copy.
- A "Your Anthropic key" box on the profile and plan pages. It keeps the key in this tab only (`sessionStorage`), unless the person ticks "Remember on this device".
- The browser calls `api.anthropic.com` directly with the `anthropic-dangerous-direct-browser-access` header. The key never reaches a Lodelock server.
- With no key and no credits, the AI buttons explain the choice: add a key, buy credits, or use the free template.
- jointlc.org stops serving AI calls on its own key.

### Phase 2: your key for enrichment

- The browser cannot read company sites itself, because browsers block cross-site reads. A new free route, `GET /v1/companies/<id>/pages`, returns the page text the Worker read, within `robots.txt`.
- The browser sends those pages to Claude with the person's key.
- It posts the candidates to `POST /v1/companies/<id>/candidates`. The Worker keeps only quotes it finds word for word in the pages it read, as enrichment does now. So a key holder cannot add evidence that is not on the page.

### Phase 3: measure real costs

- Log each paid call's `usage` token counts and model, with no text from the request or the reply.
- Set the credit prices from the median and the 90th percentile cost of each step.

### Phase 4: credits (later)

- Card payments through a processor such as Stripe, in $5 packs.
- Credits belong to the member cookie's account. Each call deducts its measured price.
- Needs a decision on the processor, refunds and tax before it starts.

## Done when

- A person runs every step without the maintainer's key: clone, own key in the browser, or credits.
- The jointlc.org key serves only paid calls.
