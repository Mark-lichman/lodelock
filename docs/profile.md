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

## Job scout files

"Export for job scout" downloads two files for [verified-job-scout](https://github.com/Mark-lichman/verified-job-scout):

- `profile.md`, with the four headings job scout reads: Who I am, What I want, Rules, Strengths to lead with.
- `config-lodelock.toml`, with `[search] title_include`, `title_exclude`, `location_include`, `remote_ok` and `max_age_days`, `[pay] floor` and `[discovery] queries`. Copy these parts into your `config.toml`. Your `[boards]`, `[registry]` and `[notify]` parts stay yours.

Each title becomes a whole-word title rule. "Staff Engineer" becomes `\bstaff\s+engineer\b`. A 1 month search sets `max_age_days` to 7, longer searches to 14.

"Import profile.md or a profile file" reads either file back. A `profile.md` line it cannot map, such as "Hybrid is fine within 50 miles of Oakland", goes into the summary, so the import loses no text.
