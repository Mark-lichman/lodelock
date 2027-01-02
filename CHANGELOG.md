# Changelog

## 0.6.2 (the shared reads release)

- **Shared reads:** when several people open the match page at once, one request reads the database and the others wait for its copy. The copy serves every Cloudflare location. Before, each uncached load read about 236,000 rows.
- **Migration:** `0015_shared_reads.sql` adds the tables `shared_reads` and `shared_locks`. Apply it with `wrangler d1 migrations apply`. Without it, the Worker reads the database for each uncached load, as before.
- **Docs:** docs/design/evidence-checks.md holds the design for evidence checks, human review and role alerts. The database docs explain the hidden review state.

## 0.6.1 (the cheaper reads release)

- **Pace of new roles:** `GET /v1/growth` finds reposts in one pass over the roles. On the live database, rows read fell from 671,948 to 87,264, with the same counts.
- **Role list pages:** `GET /v1/roles` takes `after`, a cursor from the answer before, so a page reads about as many rows as it returns. `offset` and `next` still work.
- **Edge cache:** the Worker keeps the match page's list of open roles for three hours, and the growth signals and role counts for a day. A company page still reads its own job board live. No migration.

## 0.6.0 (the live registry release)

- **Live registry on the match page:** the match page, the company page and the plan read every company from the database, not the file packed with the release. A new route, `GET /v1/registry`, returns the list without quotes, and the Worker keeps it for an hour. If the API does not answer, the pages read `web/registry.json`.
- **Company search:** "Find a company" on the match page searches the whole list by name or website. The page shows 25 companies at a time and loads a company's evidence when a person opens it.
- **Dealbreaker change:** "Publishes too little to check" counts only signals that someone looked for and did not find. Before, it also ruled out companies checked only in part. A tool that copies this score, such as verified-job-scout, needs the same change.
- **Plan wording:** a plan with no known team reads as whole sentences, quotes the person's own words once, and counts evidence out of all 14 signals. An old template plan with the broken text is made again when it opens, unless the person has started it.
- **Privacy text:** the start page and the profile page say when answers leave the browser. They no longer say that nothing is ever sent.
- **robots.txt:** the Worker and the free checks read wildcard rules (`*` and `$`) correctly.
- **Nightly copy:** a layoff date in the future no longer stops the nightly job, and its tests work with a large registry.
- **Data sources:** docs/data-sources.md shows where every fact comes from, with diagrams.

## 0.5.0 (the one registry release)

- **One shared registry:** every copy of Lodelock, a fork, a clone or an agent, sends registry data to the shared registry. `web/upstream.js` holds the shared repo and API addresses.
- **`npm run contribute`:** sends a quote to the shared API with no key, or prints a filled-in upstream issue form for a new company or a correction. `--dry-run` sends nothing.
- **Submission source:** `POST /v1/evidence` takes an optional `via` (`web`, `agent`, `script` or `fork`, default `web`). The Worker stores it in the writer, such as `submission:agent`. It grants nothing. No migration.
- **Agent guide:** `AGENTS.md` tells agents where to send data and the rules they follow. CONTRIBUTING has a new "One registry" section.
- **Code owners:** `.github/CODEOWNERS` names the reviewer for the registry, the schema, the Worker and the workflows.

## 0.4.5 (the registry links release)

- **Headquarters check:** a company with an unknown country (`XX`) shows "Headquarters not confirmed" on its page. The warning names the open registries the review checks read, and links the California and Delaware searches, which block automated reads.
- **Correction link:** the warning links the correction form, filled in for the company. The form has a new "Headquarters country" choice, and docs/corrections.md explains the steps.

## 0.4.4 (the dump reads fix)

- **Dump route:** the dump reads every record in three queries, not three per company. With over 500 companies, it passed the free plan limit of 50 queries per request and returned 500.
- **Daily email:** the email reads the records of companies with new roles in three queries per 90 companies.
- **Tech seed:** 10 new registry files from phase 1 of the tech seed plan (docs/plan-tech-seed.md): Veeva Systems, Planet Labs, Benevity, Change.org, Posit, Coursera, Fairphone, Bluesky Social, Kagi and Amalgamated Bank.
- **SEC count test:** the test now checks for at least 12 companies with an SEC number, not an exact count.

## 0.4.3 (the intake reads fix)

- **Duplicate check:** an intake request reads the companies table once, not twice per board. A company the request adds still matches a later board in the same request.
- **Limit counts:** the hourly and daily intake counts run once per request. Migration 0014 adds `intake(sender, state, received_at)`, so the hourly count reads only the sender's accepted rows. Apply it with `wrangler d1 migrations apply`.

## 0.4.2 (the database reads fix)

- **Fewer database reads:** the scout intake and the hourly board check read one board's roles by a key range on the primary key, not the whole roles table. One scout run of 553 boards now reads about 50,000 rows, down from about 10 million.
- **Intake indexes:** migration 0013 adds `intake(state, received_at)` for the daily cap and `boards(ats, lower(board))` for the known board lookup. Apply it with `wrangler d1 migrations apply`.

## 0.4.1 (the price text fix)

- **Pass price text:** the account page and the AI choice card show $5.46, the price on the payment page.

## 0.4.0 (the launch release)

Accounts that keep a profile across devices, requests for new companies and a daily email of new roles, for the launch on jointlc.org. See docs/plan-launch-jointlc.md.

- **Saved profile:** a signed-in member saves the mission, what they want and the search length to the account, off by default. It never saves the resume, skills or stories. A new device loads the saved copy after sign-in. Delete removes it at once. See docs/search-pass.md.
- **Header pill:** every page but the account page shows "Sign in", or "Signed in" with the pass days left.
- **Request a company:** `POST /v1/intake/request` takes a name, a website and an optional job board. It checks the site and the employer rules, adds the company as unreviewed, runs the benefit corporation check and queues enrichment. A signed-in member can ask for an email when the company is scored.
- **Daily email:** a member with a saved profile turns on an email of new open roles that fit. The cron scores them once a day at `DAILY_HOUR` with no Claude call, at most 15 roles and 3 per company, and posts one event per account to the CRM.
- **Search pass setup:** the pass costs $5.46, so $5.00 is left after the Stripe fee. docs/search-pass.md holds the tag-based payment workflow, the pass end workflow and tests P1 to P7.
- **Migrations:** `0010_saved_profiles.sql`, `0011_company_watches.sql` and `0012_daily_email.sql`.

## 0.3.0 (the interview release)

Open access on a person's own key or a search pass, signs that a company will hire soon, and the steps from an application to an interview. See docs/plan-open-access.md, docs/plan-interview-strategy.md and docs/plan-launch-jointlc.md.

- **Own key:** the AI steps (resume read, plan draft, enrichment) run in the browser on the person's own Anthropic key. The site key serves the cron only when `SITE_KEY_AI` is `off`. See docs/plan-open-access.md.
- **AI costs:** each AI call records its tokens and cost in `ai_usage`, and `web/costs.js` caps each step.
- **Search pass:** a member signs in with a one-time email link, and the Worker reads the pass from the CRM contact: the tag `lodelock-pass` and a date field. See docs/search-pass.md.
- **Likely to hire soon:** Form D raises, federal contracts, the pace of new roles and WARN notices from about 40 more states. Weak signs for doubted growth records. A recent layoff shows as a caution. See docs/fit.md#likely-to-hire-soon.
- **Match page:** a Best fit sort, a "Not checked yet" list, companies you applied to, every open role read, and country-wide roles counted.
- **Website check:** `scripts/check-websites.mjs` checks each company's website against its job board, and `GET /v1/boards` lists the boards.
- **Channel record:** the tracker records how each application went in (referral, cold, recruiter), and a "What works for you" panel compares them.
- **Story bank:** four to eight stories in the profile, each with a number. Each plan picks the stories whose tags match the company, and every draft note cites one.
- **Timing and the hiring manager:** the plan reads the posting's "reports to" line and gives the manager's title and a search, never a name. Roles show their age.
- **Follow-up and the stage check:** a dated follow-up after each application, and a note when a role is above the person's recent titles, or is a senior role at a company that just raised a large round.
- **Measure the tactics:** after 30 applications, a step the person's record shows no gain from is marked optional.
- **Narrative and a small piece of work:** the plan leads with the narrative whose tags fit, and a short plan sends a one-page idea.
- **Plan for one role:** each fitting role on the match page links to a plan aimed at it. The manager search reads that role's posting, and the narrative pick ranks the role's own words first.
- **Registry:** GitLab added, unreviewed. One-word WARN matches are claimed.

## 0.2.0 (the job search release)

A profile, hiring fit, a long plan aimed at one role, and a tracker, on a public database the job scout feeds. See docs/plan-job-search.md and docs/launch.md.

- **Public database:** company records in Cloudflare D1, a public read API, a write API with hashed keys, an append-only change log, seed SQL from YAML or a dump, and a nightly job that copies the database back to git and publishes a release. See docs/database.md.

- **Light evidence:** two new source kinds (`leader`, `inferred`), an `extracted` status, caps on how much each kind counts, and an evidence depth per company (full, partial, light). See docs/signals.md.
- **New signals:** `founder_mission`, with five protection tags and five completeness tags, and `automation_stance`, with product and inside positions, the roles helped or replaced, and a softening statement. Two new mission questions weight them.
- **Duolingo:** added from press reports of its April 2025 AI memo. It scores "does not fit" for a person who wants to avoid companies that replace people.
- **Company page:** `web/company.html` shows layoff history first, then people and automation, founder mission, the other signals and evidence waiting for review. The match page links to it, shows each company's depth and review state, and can hide light companies.
- **Enrichment and submissions:** `POST /v1/companies/<id>/enrich` reads a company's own pages with Claude and keeps only quotes found word for word. `POST /v1/evidence` takes a link and a quote from anyone, for review.
- **Scout intake:** `POST /v1/intake` takes companies, boards and roles from verified-job-scout, after checks: the board answers, the site answers, no job boards, duplicates merge, rate limits and a daily cap. See docs/database.md#intake.
- **Roles history:** each role keeps `first_seen`, `last_seen` and `closed_at`, with a function and a level from its title.
- **Enrichment queue:** an hourly cron enriches new companies, at most `ENRICH_PER_RUN` (5) a run. Companies with no evidence yet stay off the match page.
- **Profile:** `web/profile.html` reads a pasted resume in the browser with word lists, or with Claude after it shows the exact text it sends, with no name or contact lines. It exports job scout's `profile.md` and config parts, and imports them back. See docs/profile.md.
- **Hiring fit:** the match page shows hiring fit next to governance, with a sort switch and no blended score. It counts open roles that fit the profile and similar roles from the last 12 months. Filters hide unreviewed companies, companies with no fitting open role, and roles that are not remote. See docs/fit.md.
- **Search length:** a 1 or 3 month search counts mission weights of 1 and 2 at 0.5 or 0.75, sorts by hiring fit, and shows the score at full weights. Weight 3 and dealbreakers never drop.
- **Live roles:** the Worker reads a company's job board before the company page lists a role as open, and the hourly cron reads up to `BOARD_CHECKS_PER_RUN` boards (20). Both close roles the board dropped.
- **Keyword check:** each open role on the company page checks the resume against the posting in the browser, with `@pranavraut033/ats-checker` 2.0.0 (MIT), vendored in `web/vendor/`. Only the role id goes to the Worker. The page calls the result a keyword match, not an ATS score.
- **Work like yours:** a warning on the card and the company page when a company says it replaces roles like the person's own. It does not change the score.
- **Attention strategy:** the plan page makes a `lodelock-plan/2` plan with a target role cited from the roles history, a research list of searches, and dated touchpoints over the search length. Asks come at most once per 90 days. Every draft message passes job scout's fact check. The AI draft adds three messages and has no field for a person's name. See docs/strategy.md.
- **Tracker:** `web/tracker.html` shows the next step at each company, with "Mark done", "Push a week" and "Skip", notes and an applied list. It exports a calendar file (`.ics`), job scout's `state/applied.csv` and a tracker file. See docs/tracker.md.
- **Review backlog:** `scripts/review.mjs` lists unreviewed companies and approves them with a maintainer key. See docs/evidence.md.
- Rankings shift slightly: the two new signals add to every company's best possible score, so near ties swap places. No company moves on or off the ruled-out list.

## 0.1.0 (first release)

- **Registry:** 30 companies with cited governance signals, a schema, a signal guide and a validator.
- **Mission:** reads the jointlc.org/sit/ map, asks ten governance values questions and exports a mission file.
- **Match:** ranks every company against the mission and shows the evidence behind each signal.
- **Evidence update:** a weekly job checks SEC EDGAR, B Lab and Texas WARN notices, marks stale signals and opens a pull request.
- **Strategy:** a 90-day plan per company, from a template or drafted with Claude through the Worker.
- **Launch:** a correction process, issue forms, a pull request checklist and a theme hook for host sites.
