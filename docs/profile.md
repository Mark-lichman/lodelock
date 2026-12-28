# Your profile

The profile page, `web/profile.html`, holds your resume read and the work you want. It writes a `lodelock-profile/1` file ([schema/profile.schema.json](../schema/profile.schema.json)). The profile stays in your browser. Lodelock's database never sees it.

## Reading the resume

| Button | What it does | What leaves the browser |
|---|---|---|
| Read it here | Word lists find skills, years of work, recent titles and fields | Nothing |
| Read it with AI | Claude reads the resume, through `POST /api/lodelock/profile` | The resume without the name line and contact lines. The page shows the exact text first, and sends it only after "Send". |

Both reads remove these lines first: the first short line (taken as your name), and any line with an email, a phone number, a web link or a street address. The Worker removes them again before it calls Claude. It stores and logs nothing. One AI read is one Claude call.

The local read rules:

- A skill comes from a list of about 100 names and their other spellings. Five or more mentions make it `expert`, three or more `strong`, otherwise `working`.
- Years of work add up the date ranges, such as `Mar 2021 – Present` or `2017 - 2021`. Overlapping jobs count once.
- A recent title is a short line with a title word, such as engineer, designer, manager or director.
- A field (such as health or climate) needs two mentions.

Every skill is yours to rename, change or remove.

## What you want

Search length (1, 3, 6 or 12 months), target titles and titles to leave out, the kind of work and level, fields, company stage, places, remote and a pay floor. With no kind of work or level ticked, the page reads them from your titles.

Phase 5 uses the search length: a 1 or 3 month search counts mission weights of 1 and 2 for less.

## Your top stories

Part 4 of the profile page holds your story bank: the four to eight stories you tell in every interview. Each story has:

| Field | What to write |
|---|---|
| Title | A short name, such as "Verification launch". Plans and the tracker name the story by it, so each title is different. |
| What it proves | One sentence on what the story shows about you. |
| Customer | Who the work served. |
| Your decision | The choice you made, in your own words. |
| The number | A real figure from the work, such as "checks went from 3 days to under 1 hour". The check asks for at least one digit. |
| Result | What happened after. |
| Tags | 1 to 8 skills and fields, such as `healthcare`, `payments`, `0-to-1`. |

- **The check.** Every field is required, so every story names a customer, your own decision, a real number and a result. Below four stories, the page shows a note, not an error.
- **How plans use them.** A plan picks the two or three stories whose tags appear in the company's evidence and open role titles, and each draft note cites one ([strategy.md](strategy.md#stories)).
- **Privacy.** Stories stay in the profile in this browser and in the profile file you download. They leave the browser only in an AI plan draft, and only the two or three the plan picked. The plan page shows the exact text before you send it. The job scout export leaves them out.

The code is `web/stories.js`. The schema is the `stories` part of [schema/profile.schema.json](../schema/profile.schema.json).

## Your narrative

Part 5 of the profile page holds up to three narratives: the one line you lead with, such as "Healthcare product leader". Each narrative has:

| Field | What to write |
|---|---|
| Label | A short name, such as "Healthcare product leader". |
| Pitch | One or two sentences that open a note or a call. |
| Resume version | Optional: the name of the resume that tells this narrative, such as "Healthcare v2". |
| Tags | 1 to 8 fields, such as `healthcare`, `payments`. |

- **How plans use them.** A plan picks the narrative whose tags appear most in the company's text, the first one on a tie or with no match. The plan page shows it in a "Lead with" card ([strategy.md](strategy.md#lead-with)).
- **The tracker.** "Record" fills the resume version from the plan's narrative. The panel then counts replies and interviews by resume version.
- **Privacy.** An AI plan draft gets the label and the pitch of the picked narrative only.

The schema is the `narratives` part of [schema/profile.schema.json](../schema/profile.schema.json).

## Job scout files

"Export for job scout" downloads two files for [verified-job-scout](https://github.com/Mark-lichman/verified-job-scout):

- `profile.md`, with the four headings job scout reads: Who I am, What I want, Rules, Strengths to lead with.
- `config-lodelock.toml`, with `[search] title_include`, `title_exclude`, `location_include`, `remote_ok` and `max_age_days`, `[pay] floor` and `[discovery] queries`. Copy these parts into your `config.toml`. Your `[boards]`, `[registry]` and `[notify]` parts stay yours.

Each title becomes a whole-word title rule. "Staff Engineer" becomes `\bstaff\s+engineer\b`. A 1 month search sets `max_age_days` to 7, longer searches to 14.

"Import profile.md or a profile file" reads either file back. A `profile.md` line it cannot map, such as "Hybrid is fine within 50 miles of Oakland", goes into the summary, so the import loses no text.
