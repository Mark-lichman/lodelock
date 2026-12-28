# Your plan for one company

The strategy step turns a mission, a profile and one company into a long plan. Its aim: one person inside the company knows your work before a role opens. The page is `web/plan.html`. Open it from "Make a plan" on any card on the match page or on a company page.

The plan file is `lodelock-plan/2` ([schema/plan.schema.json](../schema/plan.schema.json)). It has these parts, in this order:

1. **Target role.** One role to reach, such as "Engineering manager, Growth". The reason cites the roles history, for example "6 engineering roles seen in 12 months, 3 open now, 2 of the roles that fit you name the Growth team". A team is named only when at least two roles name it. With no roles history, the plan says so.
2. **Research list.** Searches you run. The first finds your 1st and 2nd degree LinkedIn connections at the company. The rest find the team and its public work: the company's own site, talks, GitHub, podcasts, news, and a LinkedIn people search for the target role. Every link is a search. The plan never names a person, and no code fetches LinkedIn.
3. **Stories to tell.** The two or three stories from your profile that fit this company ([below](#stories)).
4. **Touchpoints.** Dated steps over your profile's search length (3 months if you have not said). Each has a kind, a date window, an action, a reason, and for talk, engage, share and ask, a draft message.
5. **When a role opens** (`on_open`). A referral request with no date. The tracker shows it as due as soon as the company has an open role that fits you.
6. **The first 90 days:** skill gaps, a portfolio project, an outreach list, questions to ask and a week-by-week task list, as in 0.1.

## Touchpoints

Every plan has two tracks. The fast track finds who you already know and asks for a talk in weeks 3 to 6. The long track (follow, engage, share) builds the tie with the team. The steps overlap.

| Search length | Steps | Talk request | Later ask |
|---|---|---|---|
| 1 month | connect, talk, share, review | Days 5 to 11 | None |
| 3 months (default) | connect, follow, talk, engage, share, review | Weeks 3 to 6 | None |
| 6 months | connect, follow, talk, engage, contribute, publish, share, ask, review | Weeks 3 to 6 | Days 113 to 140 |
| 12 months | the 6 month steps, plus engage, ask, review | Weeks 3 to 6 | Days 141 to 168, and 251 to 281 |

- A talk and an ask both count as asks. The plan has at most one per 90 days, and a test checks it for every length.
- The referral request for an open role (`on_open`) is the one ask that does not wait. A role like yours fills in about 75 days, so a dated ask misses it.
- Every plan ends with a review: extend the plan, or move to the next company.
- Short searches skip `contribute` and `publish`. Their `share` step sends past work in place of a project write-up. In longer plans the project takes two or three weeks.

### Why 3 months is the default

| Finding | Source |
|---|---|
| Referred candidates reach an interview 40% of the time, cold applicants 3% | [Ashby, referrals report](https://www.ashbyhq.com/talent-trends-report/reports/referrals?read=full), data 2021 to 2024 |
| Moderately weak ties produce the most job moves, more so in digital industries | [Rajkumar et al., Science, 2022](https://pubmed.ncbi.nlm.nih.gov/36107999/) |
| Technical roles take a median 75 days to fill | [Ashby 2026 benchmarks](https://www.ashbyhq.com/talent-trends-report/reports/recruiting-operations-benchmarks-talent-trends?view=full), data to March 2026 |
| The median unemployment spell in professional and business services was 10.6 weeks in 2025, the mean 23.7 | [BLS table 32](https://www.bls.gov/cps/cpsaat32.htm) |

No study measures informational interviews, or how long a contact takes to become a referral. The 90 days between asks is a design choice.

## The hiring manager

The plan page has a card for the hiring manager. "Find the hiring manager's title" reads up to three open role postings, the target role's first, and stops at the first "reports to" line ([fit.md](fit.md#the-hiring-managers-title)). The plan then keeps a `manager` step:

- the title, such as "VP of Product", and the role it came from
- a LinkedIn people search for that title at the company
- a short note to the manager that cites the plan's best story and asks for 15 minutes before you apply

The fact check runs on the note. With no title in any posting, or no open role, the step searches for the plan's target role and says so (`guessed`). The step never names a person. "Use the template" keeps it, and the referral asks.

## Stories

The plan picks stories from the story bank in your profile ([profile.md](profile.md#your-top-stories)). `pickStories()` in `web/stories.js`:

1. Collects the company's text: its name, mission, every signal's value, summary and tags, the open role titles, and the target role and team.
2. Counts each story's tags that appear there as whole words. A tag also matches its plural.
3. Keeps up to three stories with at least one match, most matches first, profile order on a tie.
4. Fills in from the first stories in the profile when fewer than two match, so a plan names two stories whenever you have two. A story that fills in shows "No tag matched".

The plan stores a copy of each picked story under `stories`, with the tags that matched. Each draft note (talk, engage, share, ask and the referral request) cites one story in one sentence, by its title: "One example: Lesson engine, for two county colleges, where weekly users went from 400 to 2,100." The customer and title keep your own words, so write them as they read mid-sentence. The notes take the stories in turn, and the referral request uses the best match. The touchpoint records the title as `story`. Without stories, the notes keep placeholders such as `<your past team>`.

The AI draft gets the picked stories, never the rest of the bank. It returns a `bridges` list: one sentence per story that ties it to the company's work. Its messages cite a story by title. A message that cites none gets its touchpoint's story sentence added, so every note still cites one. The fact check counts the stories as a source, so a story's own number stays in the note.

## Lead with

The plan keeps the profile narrative that fits the company best ([profile.md](profile.md#your-narrative)) under `narrative`. `pickNarrative()` in `web/stories.js` counts each narrative's tags in the company's text, the same way stories match. The plan page shows a "Lead with" card with the label, the pitch and the resume version to send. The AI draft gets a "Lead with" line, so its notes open with the same pitch.

## A small piece of work

A plan of 1 or 3 months has no time to publish a project. Its share step sends a small piece of work instead: a one-page idea on a problem the company named, or a 2 minute video of it. The plan keeps it under `artifact`:

1. The problem: one problem the team or its customers named in public, in their words.
2. The idea: one change you would make, and who it helps.
3. The test: how you would check it in 30 days, and the number that would move.
4. Why you: the plan's best story, with its number.
5. Keep it to one page, or a 2 minute screen recording.

The share note links to it: "I wrote a one-page idea on it: <link>." A plan of 6 or 12 months keeps the published project and has no `artifact`. The tracker records what you sent with an application (`artifact`: one-page idea, video or project), and the panel counts replies and interviews by it.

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
| Sends data | No | Mission roles, own words and weights, the skills note, the profile's skills, strengths and target titles, the two or three stories the plan picked, the target role, the company's open role titles and its public evidence go to Claude. Never the resume text, the rules or the pay floor. |

The AI draft returns `LONG_SCHEMA` in `web/strategy.js`: the 0.1 draft, four messages (talk, engage, share, ask) and one bridge per story. Each message names one specific detail about the team as a placeholder. The schema has no field for a person's name. The target role, the research list and the dates always come from the browser, so the AI cannot change what the plan cites. The page checks the draft with `isDraft()` and runs the fact check on the messages before it shows them. "Download the plan" saves a Markdown file with a checkbox per step and task.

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
