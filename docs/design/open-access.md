# Design: three ways to use the AI steps

Status: draft for approval. It designs the screens for [plan-open-access.md](../plan-open-access.md), the daily job email and company requests.

The mockup at [web/mockup/access.html](../../web/mockup/access.html) shows every screen below with fake data. Open it with `npm run serve`, then go to `/mockup/access.html`.

## What is free and what is not

Most of Lodelock is free and needs no key: the mission, the match, hiring fit, the keyword check, the template plan, the tracker and the free governance checks. Three steps call Claude, and Claude costs money:

| AI step | Where the button is | Free fallback |
|---|---|---|
| Resume read | Profile: "Read it with AI" | "Read it here", the local word-list read |
| Plan draft | Plan: "Draft with AI" | The template plan |
| Enrich a company | Company: "Find evidence with AI" | The free governance checks |

## The three ways

| Way | Who pays | Where the key lives | Email and community opt-in | Price of a typical search |
|---|---|---|---|---|
| Run it yourself | You, on your own Anthropic bill | Your own Worker (`.dev.vars`) | Not needed | About $1.57 |
| Your own key | You, on your own Anthropic bill | This browser only | Needed | About $1.57 |
| Search pass | You, to Lodelock: $5 for 90 days | Nowhere: the site's key | Needed | $5, up to about 3 searches |

A typical search is 1 resume read, 3 plan drafts and 10 enrichments. The costs come from the estimates in [plan-open-access.md](../plan-open-access.md#the-search-pass). Phase 3 measures the real costs before the pass goes on sale.

## The search pass

One product, one price: **$5 for 90 days.** A job search has an end, so the pass has one too. There are no credits, no balance and no per-step charge.

| Included in 90 days | Cap | Claude cost at the cap |
|---|---|---|
| Resume reads | 3 | $0.18 |
| Plan drafts | 9 | $1.26 |
| Company enrichments | 30 | $3.30 |
| Total | About 3 full searches | About $4.74 |

- **Payment.** Members buy the pass in the community CRM (GoHighLevel), which charges through Stripe. Stripe keeps about $0.45 of the $5.
- **Win-win.** A typical search costs about $1.57, so most passes leave $2 to $3 after fees. A person who uses every step costs about $0.20 more than the pass brings in. That is the price of a cap people never hit by surprise.
- **At the cap or the end date,** each AI button falls back to its free version. Nothing locks, and nothing is lost.
- **Supporters.** The CRM page offers $5, $10 or $20 for the same pass. Payments above $5 fund passes for people who cannot pay.
- **Price check.** Teal charges $79 for 90 days of its premium plan. Most job seekers will pay for this pass only if they use the AI steps.

## Rules

1. **Free first.** A person never sees the choice until they press an AI button. Every free step works with no key, no pass and no choice.
2. **One choice, asked once.** The first AI button opens the chooser. The answer is saved as `lodelock_ai` (`key`, `pass` or `ask`). Later AI buttons use it with no dialog. The person changes it under "How AI steps run" on the account page.
3. **Show before send.** Every AI call first shows what it sends and what it costs, with "Send" and "Cancel". This rule exists today for the resume read and stays for all three steps.
4. **The key never reaches a Lodelock server.** With "Your own key", the browser calls `api.anthropic.com` directly. The page says so next to the key box.
5. **The key stays in this tab** (`sessionStorage`) unless the person ticks "Remember on this device" (`localStorage`). "Forget my key" clears both.
6. **The hosted site needs the member email.** Both hosted ways, own key and the search pass, sit behind the email and community opt-in that the site uses today. Running it yourself needs neither.
7. **The pass belongs to the member email.** The account is the email the person gave at the gate, plus their saved profile if they choose. No password: a sign-in link goes to that email.
8. **The CRM is the record of who paid.** A CRM workflow tags the contact `lodelock-pass` and sets a `lodelock_pass_until` date when a payment succeeds. The Worker reads that contact by email at sign-in, through the CRM API, and keeps the date in D1. Lodelock stores no card data and handles no payment.
9. **The Worker counts AI steps.** One row per call in D1: member, step, date, model and token counts. The cap check is one count against that table.
10. **No request text is logged.** The usage list keeps the step, the date, the model and the token counts. Never the resume, the plan or the pages.

## Screens

### 1. The chooser (first AI button)

A dialog titled "This step uses AI". It opens over the page the person is on.

- One line on what the step does and its free fallback, for example "Claude reads your resume and fills your skills. The free read here works too, with fewer skills found."
- Three cards, in this order:
  1. **Use your own Anthropic key.** "You pay Anthropic directly, about $0.06 for this step. Your key stays in this browser." Button: "Add my key".
  2. **Get a search pass.** "$5 for 90 days. Covers about 3 full searches. No key needed." Button: "Get a pass", which opens the account page. A signed-out member sees "Sign in to get a pass". A pass holder sees "Use your search pass" with what is left for the step. Where the pass is not set up, this card shows "Coming later" and no button.
  3. **Run Lodelock yourself.** "Clone the free code and use your own key on your own computer." Link: "How to run it".
- Below the cards: "Not now, use the free version" closes the dialog and runs the free fallback.

### 2. Add your own key

A panel that replaces the chooser.

- A password field: "Anthropic API key". A link: "Get a key at console.anthropic.com".
- A checkbox: "Remember on this device". Unticked by default.
- A note: "Your key goes from this browser to Anthropic only. Lodelock's server never sees it. Anthropic bills you for each call."
- Button: "Check and save". It sends one tiny request to check the key.
- Then the step's "Show before send" dialog opens, as rule 3.

### 3. Your account and search pass

A page, `account.html`, that opens from the chooser or the header.

- **Your account.** The email from the gate, and "Send me a sign-in link" for another device. "Save my profile to my account" keeps the profile with the account, so it follows the person across devices. Unticked by default: the profile stays in the browser.
- **Search pass.** With no pass: "Get a search pass, $5 for 90 days". With a pass: "Active until 2027-03-26" and what is left of each cap, for example "Plan drafts: 6 of 9 left". Below it, "Renew" when 14 days or fewer remain.
- **How AI steps run.** Three choices: "My own key", "My search pass", "Ask me each time".
- **Usage.** One row for each AI call: date, step, company or plan name. No text from the call.

### 4. Run Lodelock yourself

A page, `run.html`, that is also the top of the README.

- Four steps with copy buttons: clone, `npm install`, add `ANTHROPIC_API_KEY` to `.dev.vars`, `npm run serve`.
- What it costs: "Only your own Anthropic bill. A typical search costs about $1.57."
- How to give back: "Found an error in a company record? Open an issue." and a link to CONTRIBUTING.md.

### 5. The header pill

On every hosted page, once a choice is saved, a small pill next to "Research" shows how AI steps run: "AI: your key", "AI: pass until 2027-03-26" or "AI: free only". It links to the account page.

## States

| State | What shows |
|---|---|
| Key fails the check | "Anthropic did not accept this key. Check that you copied all of it." The key is not saved. |
| Key out of money (Anthropic answers 402 or a credit error) | "Your Anthropic account is out of credit. Add credit at console.anthropic.com, or use the free version." |
| Anthropic busy (429 or 529) | "Anthropic is busy. Try again in a minute." The step does not count against the cap. |
| A step reaches its cap | "You used all 9 plan drafts in your pass. This one uses the free template. Renew your pass for more." |
| Pass ended | "Your search pass ended on 2027-03-26. AI steps now use the free versions. Renew for $5." |
| Paid, but no pass yet | "Your payment is in. Your pass turns on within a few minutes." and a "Check again" button. |
| Payment failed | The payment page's own message. No pass is added. |
| A call fails | The step does not count against the cap. |
| Signed out on a new device | "Your pass and saved profile are in your account. Send me a sign-in link." |

## Daily job emails

A daily email lists new open roles that fit the person. Each role shows how its company scores on the person's mission, with a link to the company page on the Lodelock site. Two ways send it:

| Way | Who runs it | Fit scoring | Mission score | Cost |
|---|---|---|---|---|
| verified-job-scout | The person, on their own computer | Claude, with their own key | Computed on their computer from the public registry | Their own Anthropic bill |
| Hosted email on jointlc.org | The site, once a day | The free rules in `web/fit.js`, no AI | Computed on the server from their saved mission | Free to the person |

Rules:

1. **The scout sends nothing about the person.** It downloads the public `registry.json` once a day and scores each company on the person's computer against their exported mission file. A shared set of test cases keeps the scout's Python score equal to `web/match.js`.
2. **The hosted email needs a saved account.** It turns on only if the person ticks "Save my profile to my account" and "Email me new roles that fit". Both are off by default.
3. **Every role links to its company page**, `company.html?id=<id>`. The page scores against the mission in the browser, so the person sees the full evidence behind the number.
4. **A company with no score gets a request link.** The line reads "Not scored yet. Ask Lodelock to score it." One click sends the request in the next section.
5. **One email a day, at most 15 roles,** in best fit order (see [fit.md](../fit.md#sort)). Every email has an unsubscribe link, separate from the community opt-in.

### Screen 6. The email

Each role is one block:

- **Role.** Title, company, place, pay range, posted date, and the link to apply on the employer's own board.
- **Fit.** The hosted email shows "Fits your titles and level" or "Close to your titles". The scout shows its Claude score and one-line reason.
- **Mission.** "Mission +14, full evidence. See the evidence" links to the company page. A company with no score shows the request link.
- **Signs.** "Likely to hire soon" signs and a layoff caution, as on the match page.
- **Applied.** "You applied here on 2026-11-22", from the person's applied list.

The email ends with: "Change what you get", "Ask Lodelock to score a company" and "Unsubscribe".

### Screen 7. Daily email settings

On the account page, under "Daily job email":

- "Email me new roles that fit", off by default.
- The send time and the most roles per email (5, 10 or 15).
- "Only companies that score above 0 on my mission".
- "Run the scout yourself instead", which links to verified-job-scout and its `[lodelock]` settings.

## Request a company

Anyone can ask Lodelock to score a company it does not have.

- **Where:** a "Don't see a company? Ask us to score it" link at the end of the match page, on a company search with no result, and in each daily email.
- **The form:** company name, website, and an optional job board link. With the member email, a box: "Email me when it is scored".
- **What happens:** the form sends `POST /v1/intake`, which exists today and is rate limited. The Worker checks that the website answers and that the company is not a duplicate, a job board or a staffing agency. Then the free governance checks run at once, and AI enrichment waits in the queue.
- **What the person sees:** "Thanks. Fieldwork Co-op is in the queue, number 4. The free checks are done." Then a link to the new company page, which shows "Unreviewed" until a maintainer reads it.

| State | What shows |
|---|---|
| Already in the registry | "Lodelock already has Fieldwork Co-op." and a link to its page |
| Website does not answer | "That website did not answer. Check the address." |
| A job board or staffing agency | "Lodelock scores employers only. This looks like a job board." |
| Too many requests today | "You reached today's limit of 5 requests. Try again tomorrow." |

## Open questions

- Which GoHighLevel plan includes memberships, payment links and API access. Check before phase 4.
- Sales tax on the pass, which the CRM and Stripe do not handle for you. Some states tax digital services.
- The refund rule, for example a full refund within 7 days if the person used no AI step.
- Whether a subscription renews the pass by itself. This design sells one-time passes, so nothing renews and nothing needs a cancel step.
- Who pays for AI enrichment of a requested company. This design uses the shared queue on the site's key, capped at 5 a day (about $0.55). Requesters with a key or a pass could skip the queue.
- The email sender for the hosted email, such as Resend or Cloudflare Email, and its free-tier limits.
- Whether the hosted email later adds Claude fit scoring to the pass.
