# 90-day plan

The strategy step turns a mission file and one company into a 90-day plan: skill gaps, a portfolio project, an outreach list, questions to ask and a week-by-week task list. The page is `web/plan.html`. Open it from "Make a 90-day plan" on any card on the match page.

## Two ways to make a plan

| | Template | AI draft |
|---|---|---|
| Code | `templatePlan()` in `web/strategy.js` | `worker/strategy.js`, called from the page |
| Needs | Nothing, works offline | The Worker and an Anthropic API key |
| Uses | The match result and the registry evidence | The same, plus the person's skills note |
| Sends data | No | Roles, own words, weights, skills note and the company's public evidence go to Claude |

Both return the same shape (`DRAFT_SCHEMA` in `web/strategy.js`). The page checks the AI draft with `isDraft()` before it shows it. "Download the plan" saves a Markdown file with a checkbox per task.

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

- The AI draft knows only the registry evidence. It has no job posts or names of people, and the prompt tells it not to invent them.
- Each draft costs one Claude call, roughly 3,000 tokens in and 3,000 out.
