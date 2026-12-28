# The tracker

The tracker page, `web/tracker.html`, shows one row per company you have a plan for ([strategy.md](strategy.md)). It reads the plans in this browser (`lodelock_plans` in localStorage). Nothing goes to a server.

## Each row

- The next step, with its date window, action, reason and draft message.
- A label: **Late** (the window has passed), **Due now**, **Coming up** or **All steps done**. Late rows sort first.
- The done steps, each with its date and your note, and an "Undo" button.
- Notes on the company, and the roles you applied to there.

| Button | What it does |
|---|---|
| Mark done | Marks the step done today, with your note. The next step moves up. |
| Push a week | Moves this step and every later step still to do by 7 days. The order holds, and asks stay at least 90 days apart. |
| Skip | Skips the step. |
| Add to calendar | Downloads a calendar file (`.ics`) for this company's steps still to do. |

## Files

| Button | File | Use |
|---|---|---|
| Add all to my calendar | `lodelock-touchpoints-<date>.ics` | One all-day event per step still to do, for every company. Each event keeps the same id, so most calendars update it in place when you import the file again. |
| Export applied list for job scout | `applied.csv` | Job scout's `state/applied.csv` format: `date,company,title,url,status`. Copy the rows into job scout's file, and it never sends those roles again. |
| Download tracker file | `lodelock-tracker-<date>.json` | Every plan, as `lodelock-tracker/1`. Keep it as a copy, or import it in another browser. |
| Import tracker file | | Reads a tracker file back. For a company in both, the newer plan wins. With the same date, the copy with more steps done wins. |

## Ask first

When a role that fits opens, the plan's card shows it, newest first, with its age. Each role has two steps in order:

1. **Ask first.** Send the referral note to the person you know best there, then press "I asked". The plan keeps the date in `referrals`.
2. **Then apply,** a day or two later, and name the person who referred you.

"Record" on a plan copies the ask date to the application as `referral_asked_at` when the titles match. Its "I wrote to the hiring manager" box sets `manager_contacted_at` to the application date.

## Follow up once

Five business days after a message with no reply, the plan's card shows one follow-up step, with a short note. The step counts these messages:

- an application with the status "applied"
- a note to the hiring manager (`manager_contacted_at`)
- a done talk, share or ask step. An engage step is a public reply, so it gets none.

The step says to follow up on a second channel: outside the application form for an application, or by email after LinkedIn and the other way round. "I followed up" or "They replied" ends it, and that message never shows a follow-up again. An interview, a rejection, an offer or a closed role ends it too. The dates are `followed_up_at`, `first_reply_at`, `manager_followed_up_at` and `manager_replied_at` on an application, and `followed_up_on` and `replied_on` on a step. "They replied" also sits in the applications table and the done list, for a reply that comes before the follow-up. The code is `web/followup.js`.

## Applications from job scout

"Import job scout applications" reads job scout's `applied.txt` (`date | Company | Title | status | how found`) or `state/applied.csv`. The list stays in this browser as `lodelock_applied`, and each import replaces it. The match page then says "You applied to N roles here" on each company you applied to, and offers "Hide companies I applied to". It matches by company name, without legal endings such as "Inc.", and a name in brackets counts too. Job scout's free-text statuses become `offer`, `rejected`, `interview`, `skipped` (for skipped or not submitted) or `applied`. Skipped roles do not count as applications.

### Tactic tags

An `applied.txt` line records its tactics as bracket tags after the title, most often in the "how found" column. "Before and after the new steps" then counts the line, even for a company with no plan:

| Tag | Records |
|---|---|
| `[asked: 2026-12-28]` | the day you asked for a referral |
| `[manager: 2026-12-29]` | the day you wrote to the hiring manager |
| `[story: Verification launch]` | the story you led with |
| `[resume: AI v2]` | the resume version |
| `[work: one_page]` | the piece of work you sent: `one_page`, `video` or `project` |
| `[posted: 3]` | the role's age in days when you applied |
| `[followed: 2027-01-05]` | the day you followed up |
| `[replied: 2027-01-06]` | the day they replied |

A later line for the same role adds the follow-up and reply tags. A tag with a bad date or value is ignored.

Application statuses are `applied`, `interview`, `rejected`, `offer`, `skipped` and `closed`. Job scout reads them with its own rules: `interview`, `rejected` and `skipped` hold their meaning there, and the rest count as pending.

## What works for you

The panel counts applications, the ones that got a reply, and the ones that reached an interview. A reply is one you recorded, an interview, a rejection or an offer. It reads job scout's imported rows and every plan's own applications, and shows up to four tables:

- **By how it reached the company:** cold application, referral, recruiter, the company wrote first, hiring manager direct, or not recorded.
- **By title level:** from the role title, with the roles history's level rules.
- **By the role's age when you applied:** first week, later, or not recorded.
- **By the story you led with:** each story title, or not recorded. This table shows once any application records a story.
- **By resume version:** each resume version, or not recorded. This table shows once any application records one.
- **By the piece of work you sent:** one-page idea, video, project, or none. This table shows once any application records one.

A rate shows only once a group has 10 applications. Below that, the table says "too few to compare".

- **One role, one application.** Job scout adds a line to `applied.txt` for each status change. The panel joins the lines for one company and title into one application.
- **Interviews.** A role counts as interviewed if any of its lines names an interview, a screen, an intro call or an offer, even if a rejection followed. A skipped role is not an application.
- **Channel from job scout.** The `how found` column and the status text name it. A recruiter marketplace, a recruiter, an inbound message, a referral or a hiring manager wins over a job board, because the board only found the role. The scout, a sheet, a sweep, LinkedIn and job boards count as cold. "Gmail backfill" and "not scout" say where the row came from, not how, so they stay "not recorded".
- **Fixing a channel.** "Set the channel" lists each application not recorded. A choice stays in this browser under `lodelock_channel_fixes`, and the next import keeps it.
- **Recording on a plan.** "Record" on a plan now takes the channel, the days the role had been posted, a resume version (filled from the plan's narrative), the story you led with (`story_used`), and the piece of work you sent (`artifact`). The story menu lists the plan's stories first, then the rest of your story bank.

The status `closed` means the role closed with no visible hire. See [plan-interview-strategy.md](plan-interview-strategy.md).

## Before and after the new steps

Below the panel, a second part compares the old log with the applications made under the new steps.

- **The start date.** The new steps start on the first plan's date. Change it with the date box. The choice stays in this browser as `lodelock_new_steps_since`.
- **The two periods.** Applications, replies and interviews before and after that date.
- **Each tactic.** Within the new steps, applications with the tactic against those without it:

| Tactic | Counts as "with it" |
|---|---|
| Ask for a referral first | channel "referral", or a recorded ask |
| Write to the hiring manager | channel "hiring manager", or `manager_contacted_at` |
| Apply in the first week | `days_posted` of 7 or less. Rows with no age count on neither side. |
| Lead with a story | `story_used` |
| Follow up once | a recorded follow-up |
| Send a small piece of work | `artifact` |

A tactic is "Keep" when its group reaches an interview more often, with replies breaking a tie, and "Optional for you" when it does not. Each side needs 10 applications first. After 30 applications under the new steps, an optional tactic shows "Optional for you" on the plan page (the stories, hiring manager and "When a role opens" cards) and in the tracker (the follow-up and open-role alerts). The steps stay, so the person decides. The code is `web/measure.js`.

## Where it is stored

The plan file keeps the tracker state: each touchpoint's `state`, `done_on` and `note`, plus the plan's `notes` and `applied` list ([schema/plan.schema.json](../schema/plan.schema.json)). "Use the template" on the plan page asks before it clears the steps you marked. It keeps your notes and applications.
