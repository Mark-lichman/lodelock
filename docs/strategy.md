# Your plan for one company

The strategy step turns a mission, a profile and one company into a long plan. Its aim: one person inside the company knows your work before a role opens. The page is `web/plan.html`. Open it from "Make a plan" on any card on the match page or on a company page.

The plan file is `lodelock-plan/2` ([schema/plan.schema.json](../schema/plan.schema.json)). It has five parts, in this order:

1. **Target role.** One role to reach, such as "Engineering manager, Growth". The reason cites the roles history, for example "6 engineering roles seen in 12 months, 3 open now, 2 of the roles that fit you name the Growth team". A team is named only when at least two roles name it. With no roles history, the plan says so.
2. **Research list.** Searches you run to find the team and its public work: the company's own site, talks, GitHub, podcasts, news, and a LinkedIn people search for the target role. Every link is a search. The plan never names a person, and no code fetches LinkedIn.
3. **Touchpoints.** Dated steps over your profile's search length (6 months without a profile). Each has a kind, a date window, an action, a reason, and for engage, share and ask, a draft message.
4. **The first 90 days:** skill gaps, a portfolio project, an outreach list, questions to ask and a week-by-week task list, as in 0.1.

## Touchpoints

| Search length | Steps |
|---|---|
| 1 month | engage, share, ask. The ask comes in week 2. |
| 3 months | follow, engage, share, ask |
| 6 months | follow, engage, contribute, publish, share, ask |
| 12 months | follow, engage, contribute, publish, share, ask, engage, ask |

- Short searches skip `contribute` and `publish`, because those take months. Their `share` step sends past work in place of a project write-up.
- The plan has at most one `ask` per 90 days. A test checks it for every search length.
- Each window follows the one before it, and the last one ends inside the search length.

## The fact check

Every draft message passes the fact check from verified-job-scout before the page shows it:

- A sentence with a number that is in neither your profile, your mission nor the company's evidence and roles is removed. "A 20 minute talk" counts as an ask, not a claim.
- Em and en dashes become commas.
- Stock phrases such as "reach out" and "passionate" are flagged.
- Placeholders in angle brackets, such as `<topic>` and `<link>`, are left for you to fill in.

The page shows what the check removed or flagged under each message.

## Two ways to make a plan

| | Template | AI draft |
|---|---|---|
| Code | `templatePlan()` in `web/strategy.js` | `worker/strategy.js`, called from the page |
| Needs | Nothing, works offline | The Worker and an Anthropic API key |
| Uses | The match result, the registry evidence, the profile and the roles history | The same, plus the person's skills note |
| Sends data | No | Mission roles, own words and weights, the skills note, the profile's skills, strengths and target titles, the target role, the company's open role titles and its public evidence go to Claude. Never the resume text, the rules or the pay floor. |

The AI draft returns `LONG_SCHEMA` in `web/strategy.js`: the 0.1 draft plus three messages (engage, share, ask). The schema has no field for a person's name. The target role, the research list and the dates always come from the browser, so the AI cannot change what the plan cites. The page checks the draft with `isDraft()` and runs the fact check on the messages before it shows them. "Download the plan" saves a Markdown file with a checkbox per step and task.

The template's questions come from signals that matter to the person (weight 2 or 3) and have weak, claimed, stale or missing evidence.

## The Worker

`worker/index.js` serves `web/` and `POST /api/lodelock/strategy`. It:

- accepts only same-origin requests, so other sites cannot spend the key
- limits each IP to 3 drafts a minute (`STRATEGY_LIMIT`)
- clips every field before it builds the prompt
- calls `claude-opus-5-5` at `medium` effort with structured output, and turns on the server-side refusal fallback
- stores and logs nothing

jointlc.org can mount `handle()` from `worker/index.js` inside its own Worker instead of deploying this one.

## Deploy

```
npm run build
cd worker
npm ci
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler deploy
```

For local testing, run `npx wrangler dev` in `worker/`. Put the key in `worker/.dev.vars` as `ANTHROPIC_API_KEY=...`. Never commit that file.

## Limits

- The AI draft knows the registry evidence and the open role titles. It has no posting text and no names of people, and the prompt tells it not to invent them.
- Each draft costs one Claude call, roughly 3,000 tokens in and 3,000 out.
