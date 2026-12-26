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

## Applications from job scout

"Import job scout applications" reads job scout's `applied.txt` (`date | Company | Title | status | how found`) or `state/applied.csv`. The list stays in this browser as `lodelock_applied`, and each import replaces it. The match page then says "You applied to N roles here" on each company you applied to, and offers "Hide companies I applied to". It matches by company name, without legal endings such as "Inc.", and a name in brackets counts too. Job scout's free-text statuses become `offer`, `rejected`, `interview`, `skipped` (for skipped or not submitted) or `applied`. Skipped roles do not count as applications.

Application statuses are `applied`, `interview`, `rejected`, `offer` and `skipped`. Job scout reads them with its own rules: `interview`, `rejected` and `skipped` hold their meaning there, and the rest count as pending.

## Where it is stored

The plan file keeps the tracker state: each touchpoint's `state`, `done_on` and `note`, plus the plan's `notes` and `applied` list ([schema/plan.schema.json](../schema/plan.schema.json)). "Use the template" on the plan page asks before it clears the steps you marked. It keeps your notes and applications.
