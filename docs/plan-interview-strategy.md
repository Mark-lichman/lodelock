# Plan: from application to interview

Lodelock finds companies that protect their mission. This plan helps a person get an interview there. Every tactic in it must leave a record in the tracker, so the person sees which tactics bring interviews for them, and drops the rest.

## Why

One job seeker's 2026 log, from job scout's `applied.txt`, as the phase 0 panel counts it (one row per role):

| Channel | Applications | Reached an interview |
|---|---|---|
| Cold application | 301 | 4 (1%) |
| Recruiter | 4 | 1 |
| The company wrote first | 1 | 1 |
| Not recorded | 45 | 2 |

- **Cold applications almost never worked.** 4 of 301 reached an interview.
- **The level was not the cause.** Every title level reached an interview 0% to 7% of the time, and no level stood out.
- **The warm groups are too small to prove much.** 2 of 5 recruiter and inbound applications reached an interview. The log never recorded a referral or a hiring manager contact, so their rates are unknown. Phase 0 exists to record them.
- **Outside data agrees.** Referred candidates reach an interview 40% of the time, cold applicants 3% ([Ashby referrals report](https://www.ashbyhq.com/talent-trends-report/reports/referrals?read=full)).
- **One case:** a well-funded health AI company got two cold applications. One got a rejection, the other no reply. Later, the role closed with no visible hire, and the hiring manager took a larger job. The company's recent hires came from large, well-known employers. A cold application could not compete with that pattern, and no one inside knew the applicant.

[strategy.md](strategy.md) already builds a plan whose aim is one person inside the company who knows your work. This plan adds what the log shows is missing: a record of the channel, the person's best stories, timing, and the hiring manager.

## Tactics

The tactics come from a job search course (Intentional Product Manager). Each one names the tracker field that measures it.

| # | Tactic | What Lodelock adds | Tracker field |
|---|---|---|---|
| 1 | Ask for a referral before you apply, not after | When a role opens, the tracker shows "Ask first" before "Apply". The referral step moves ahead of the application. | `channel`, `referral_asked_at` |
| 2 | Write to the hiring manager | The posting's "reports to" line gives the manager's title. The plan adds a search link for that title and a short note. It never names a person. | `manager_contacted_at`, `manager_replied` |
| 3 | Apply in the first week | The match page marks roles first seen in the last 7 days as "New this week". The tracker records the role's age at the application. | `days_posted` |
| 4 | Lead with one story that fits the company | The profile holds a story bank. The plan picks the stories that fit the company, and each draft note cites one. | `story_used` |
| 5 | Lead with your strongest domain | The profile names one narrative, such as "healthcare product leader". The tracker records the resume version. | `resume_version` |
| 6 | Send a small piece of work | Short plans offer a one-page idea or a short video in place of a full project. | `artifact` |
| 7 | Follow up once, on a second channel | Five business days after a message with no reply, the tracker shows one follow-up step. | `followed_up_at` |
| 8 | Match the title to the company's stage | The match page notes when a title is above the person's past scope at that company's size. | none, it is a warning |

## Your top stories (the story bank)

A story bank is the four to eight stories a person tells in every interview. The course has each member write them before the search. A person who already has them gets more from them if every plan and message uses them.

Each story in the profile has:

| Field | Example |
|---|---|
| `title` | Verification launch |
| `proves` | I take a regulated workflow from research to launch |
| `customer` | Medical groups |
| `decision` | Chose medical groups over hospitals after research sessions |
| `number` | Checks went from several days to under an hour |
| `result` | Live in 5 months, then a seed round |
| `tags` | Skills and domains, such as `healthcare`, `compliance`, `0-to-1` |

- **The plan uses them.** The template plan picks the two or three stories whose tags match the company's signals and open roles. The AI plan writes a one-line bridge from each story to the company's work.
- **The notes use them.** Each draft message in a touchpoint cites one story in one sentence.
- **The tracker counts them.** `story_used` shows which stories bring replies.
- **Rules:** every story names a customer, the person's own decision, a real number and a result. The profile page checks that each field is filled.

The stories stay in the browser and in the profile file, like the resume read. They leave the browser only in an AI call that the person sends, after the page shows the exact text.

## What works for you

The tracker gains a "What works for you" panel. It counts first replies and interviews by:

- channel (cold, referral, recruiter, inbound, hiring manager)
- the role's age at the application (first week or later)
- story used and resume version
- company stage and title level

A rate shows only once its group has 10 applications. Below that the panel shows counts, with "Too few to compare". The panel reads only this browser's tracker.

Importing job scout's `applied.txt` fills `channel` from its "how found" column where it can: a recruiter marketplace or an inbound email counts as recruiter or inbound, and the scout counts as cold. Every other row starts as "unknown", for the person to fix.

## Phases

### Phase 0: the channel record

Status: built. `web/channels.js` and the tracker's "What works for you" panel ([tracker.md](tracker.md#what-works-for-you)). Recorded applications carry `channel`, `days_posted` and `resume_version`, and the status `closed`. The referral, manager and follow-up dates arrive with phases 2 and 3, the steps that fill them.

- Tracker fields: `channel`, `referral_asked_at`, `manager_contacted_at`, `manager_replied`, `first_reply_at`, `days_posted`, `resume_version`, `artifact`, `followed_up_at`, `outcome` (adds `closed_no_hire`).
- Import: map job scout's "how found" column to `channel`.
- The "What works for you" panel.
- Done when the panel shows the table above from a real `applied.txt`. It does.

### Phase 1: the story bank

Status: built. `web/stories.js`, part 4 of the profile page ([profile.md](profile.md#your-top-stories)) and the plan's "Stories to tell" ([strategy.md](strategy.md#stories)). Applications record `story_used`, and the "What works for you" panel counts by story. `test/stories.test.mjs` checks the done rule at every search length.

- `stories` in `lodelock-profile/1`, with the field check.
- The template plan picks stories by tag. The AI plan writes bridges.
- Draft notes cite one story.
- Done when a plan for a test company names the two best-matched stories and every draft note cites one.

### Phase 2: timing and the hiring manager

Status: built. `web/timing.js`: "New this week" and the role's age ([fit.md](fit.md#new-this-week)), "Ask first" on the company page and in the tracker ([tracker.md](tracker.md#ask-first)), and the manager's title from the posting's "reports to" line, with a search link and a note on the plan ([strategy.md](strategy.md#the-hiring-manager)). Applications record `referral_asked_at` and `manager_contacted_at`. `test/timing.test.mjs` checks the done rule on a test board. `manager_replied` arrives with the follow-up step in phase 3.

- "New this week" on the match page and the company page.
- "Ask first" on an open role, before "Apply".
- The "reports to" line from the posting text the Worker already reads for the keyword check. The plan gets a search link and a note.
- Done when a role from a test board shows its age, its manager's title and the ask-first step.

### Phase 3: follow-up and the stage check

Status: built. `web/followup.js`: one follow-up step five business days after a message with no reply ([tracker.md](tracker.md#follow-up-once)), "They replied" buttons, a reply column in the "What works for you" panel, and the stage note on the match page ([fit.md](fit.md#the-stage-check)). The manager reply is a date, `manager_replied_at`. `test/followup.test.mjs` checks the done rule.

- The follow-up step after five business days with no reply.
- The stage warning on the match page, from the company's raises and the person's past scope.
- Done when a test tracker row with no reply shows one follow-up, and never a second.

### Phase 4: measure

Status: the measuring is built. `web/measure.js` and the tracker's "Before and after the new steps" ([tracker.md](tracker.md#before-and-after-the-new-steps)) compare the old log with the new steps, judge each tactic, and mark the ones with no gain as optional once 30 applications are in. `test/measure.test.mjs` checks it on made-up logs. The comparison itself waits for 30 real applications under the new steps.

- After 30 applications under the new steps, compare the panel with the old log.
- Keep the tactics whose groups reach an interview more often. Mark the rest as optional in the plan.

### Tactics 5 and 6: narrative and a small piece of work

Status: built. Part 5 of the profile page holds up to three narratives ([profile.md](profile.md#your-narrative)). The plan picks one by tag and shows it in a "Lead with" card ([strategy.md](strategy.md#lead-with)). Plans of 1 or 3 months send a one-page idea in the share step ([strategy.md](strategy.md#a-small-piece-of-work)). The tracker records `resume_version` and `artifact`, the panel counts by both, and the measure step judges the artifact. `test/narrative.test.mjs` checks it.

## Rules that do not change

- Plans never name a person. The manager step gives a title and a search link.
- No code fetches LinkedIn. The person runs every LinkedIn search.
- The story bank, the tracker and the profile stay in the browser.
- Employers cannot pay to change a score.
