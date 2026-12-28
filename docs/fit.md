# Hiring fit

The match page and the company page show two scores side by side: governance (the 0.1 score, from -100 to 100) and hiring fit. There is no blended score. Hiring fit needs a profile from [profile.md](profile.md). Without one, the pages work as before and say "Add a profile".

## Which open roles fit

`web/fit.js` rates each open role against the profile. The rules follow verified-job-scout's filters, in this order:

1. **Title exclude.** A title with a word from your excluded titles does not fit.
2. **Place.** "Remote only" keeps remote roles. "Remote OK" keeps remote roles, roles in a place you picked, and roles listed for a whole country with no city, such as "United States". "No remote" keeps roles in a place you picked. With no places picked, every place passes, as in job scout.
3. **Pay floor.** A role whose top pay is below your floor does not fit. A role with no pay listed passes.
4. **Title.** A title that matches one of your titles **fits**. A title that misses, for your kind of work at one of your levels, is **close to your titles**.

A role that names one of your skills in its title sorts first.

## Hiring history

The roles table keeps every role the scout saw, with its first and last day on the board. Hiring fit counts the roles seen in the last 12 months in your kinds of work, open or closed. The card says, for example, "2 open roles fit, 5 similar roles this year".

A company with no open role stays on the list, as "No open role now", because the plan is long term. The company page shows the 12-month history as a table of work and level.

## Live roles

Before a page lists a role as open, the Worker reads the company's job board:

- The company page asks for `GET /v1/companies/<id>/roles?open=1&live=1`. The Worker reads each of the company's boards, unless it read the board in the last hour. It closes each role the board no longer lists.
- The hourly cron reads up to `BOARD_CHECKS_PER_RUN` boards (default 20), oldest check first. This costs no AI call.
- Reading a posting that the board no longer has also closes the role.

A board that does not answer closes nothing. Boards with no public list (Workday, iCIMS) are never checked, so their roles show the board link only.

## Search length

The profile's search length changes the fit page. The person changes it on the fit page too.

| Search length | Mission weights 1 and 2 count | Sort by default |
|---|---|---|
| 1 month | 0.5 | Open roles now |
| 3 months | 0.75 | Best fit |
| 6 months | 1 | Best fit |
| 12 months | 1 | Best fit |

The page finds target companies, with or without an open role. So "Open roles that fit only" is off at every length, and the person turns it on.

## Sort

| Sort | Order |
|---|---|
| Best fit: mission and skills | Companies with governance above 0 that hire for your work come first. Then the rest. Inside each group, higher governance comes first, then a company likely to hire soon, then more hiring for your work. |
| Governance only | Governance score |
| Open roles now | Fitting open roles, then roles close to your titles, then similar roles this year |

A company hires for your work if an open role fits or comes close, or if it hired in your kinds of work in the last 12 months. Best fit is an order, not a blended score. A card in the first group says "Best fit: fits your mission and hires for your kinds of work."

If the person has not chosen a length, the page assumes 3 months for the plan and the sort, but counts every weight in full. The lower weights apply only to a length the person chose.

Weight 3 ("matters a lot") and dealbreakers never drop. A banner names how many signals count for less, and each card shows the score at full weights when the two differ.

## Likely to hire soon

A company that raised money, won a large contract or posts roles faster than before often hires in the next month or two. The page shows these signs beside governance and hiring fit. They never change a score. They need no profile.

The research supports separate signs, not a combined score. No published study tests a 1 to 2 month forecast for one company against its later hiring, and no vendor's "hiring intent" score has an independent check. So the signs are ordered, never added, until our own data supports weights (see [Check the signs](#check-the-signs)).

| Sign | Source | Counts if |
|---|---|---|
| Pace of new roles | The roles table | At least 3 new roles in 30 days, at least twice the monthly pace of the 90 days before, and a board watched for 90 days or more |
| Fund raise | SEC Form D (a private company's notice of a share sale), through EDGAR full-text search | Filed in the last 90 days by an issuer with the company's name |
| Federal contract | USAspending.gov | At least $100K, starting in the last 180 days, to a recipient with the company's name |
| Caution: layoff | The company's layoff history: WARN notices (a legal notice before large layoffs) and press | A layoff in the last 90 days |

| Sign | Evidence | Why this window |
|---|---|---|
| Pace of new roles | Strong. Hiring rises with vacancies at each employer (Davis, Faberman and Haltiwanger, QJE 2013). Growth postings predict later performance (Gutiérrez and others, Management Science 2020). | It measures hiring itself, so it ranks first |
| Fund raise | Moderate that funded companies grow (Puri and Zarutskie, Journal of Finance 2012). Weak on timing: one vendor study finds 23% of funded companies show hiring, with a median of 35 days to the first hire and 89% within 90 days. | 90 days covers most hires that follow a raise |
| Federal contract | Moderate. A narrow contract win raises growth for at least nine quarters (Ferraz, Finan and Szerman, Brazil). | Longer than a raise, because the effect lasts |
| Layoff | Strong in aggregate. WARN notices lead job loss by 1 to 2 months (Krolikowski and Lunsford, Journal of Applied Econometrics 2024). | A caution only: no study tests when hiring returns |

A form D is due 15 days after the first sale, so the filing can come after the money arrives.

A board read for the first time lists only roles still open, and those skew new. So the pace counts only after one of the company's roles closed 90 days ago or more, which proves the board was read back then.

Names match after legal endings such as Inc, LLC and PBC are removed. A one-word name, such as "Trellis", saves as `name_only`, because another company with that name matches too. Its line says "matched by name only, check it". Form D amendments are left out, so one raise counts once. Form D covers US private raises only.

### Weak signs

A maintainer who doubts that a record belongs to the company saves a `doubt` with it, such as "A fund named Lantern filed it." The record stays, and its line starts "Weak sign:" and ends with the doubt. A weak sign does not raise the company in the order. A script that saves the same record again keeps the doubt. To clear it, save the record with `"doubt": null`.

### Order

The signs set an order, never a sum:

1. The pace of new roles.
2. Two other signs: a raise and a contract.
3. One other sign.
4. A recent layoff puts a company below others with the same signs. It never hides one.

Best fit uses this order after governance. The list of companies not checked yet uses it first.

### Postings that do not count

Surveys find 18 to 30% of postings never lead to a hire. The pace count leaves out:

- a repost: the same title and place again within 60 days;
- an evergreen role: open more than 60 days, closed or not.

### On the page

Each card lists the signs under "Likely to hire soon", and each links to its public record. A recent layoff shows under "Caution, recent layoff". The "Likely to hire for roles that fit soon" box shows only companies with a sign that is not weak and a need for your kinds of work: an open role that fits or comes close, or a similar role this year.

`scripts/growth-signals.mjs` reads the records and saves them. It makes no AI call, so it costs nothing:

```sh
LODELOCK_API=https://jointlc.org/api/lodelock/v1/ SEC_USER_AGENT="Name contact@example.org" node scripts/growth-signals.mjs           report only
LODELOCK_API=... SEC_USER_AGENT=... LODELOCK_MAINTAINER_KEY=... node scripts/growth-signals.mjs --apply                            save them
```

The SEC refuses a client with no contact email in its User-Agent. Without `SEC_USER_AGENT`, the script skips Form D and reads contracts only. `--since=YYYY-MM-DD` sets the start (default 12 months ago), and `--only=id1,id2` reads only those companies.

### Check the signs

`scripts/check-signs.mjs` tests each sign against the roles table. It writes nothing and costs nothing:

```sh
LODELOCK_API=https://jointlc.org/api/lodelock/v1/ node scripts/check-signs.mjs
```

For each kind of sign it prints:

- **hired:** the share of signs followed by 3 or more new roles in the next 60 days;
- **base:** the same share for companies with no such sign, on the same dates;
- **lift:** hired divided by base.

A sign counts only if it came after the first role closed in the table, because before that the table misses roles that closed. It also needs 60 days of roles after it. Below 30 signs of one kind, the script says the rate means little.

Weights wait for about 200 signs of each kind. Then a fitted model (logistic regression), tested on companies it did not see, can set them. Each card would then show each sign's hired rate.

### Sources

- Davis, Faberman and Haltiwanger, QJE 2013: https://www.nber.org/papers/w16265
- Gutiérrez, Lourie, Nekrasov and Shevlin, Management Science 2020: https://pubsonline.informs.org/doi/10.1287/mnsc.2019.3450
- Puri and Zarutskie, Journal of Finance 2012: https://www.nber.org/papers/w14250
- Ferraz, Finan and Szerman, working paper: https://econbiz.de/Record/procuring-firm-growth-the-effects-of-government-purchases-on-firm-dynamics-ferraz-amaral-claudio/10011807463
- Krolikowski and Lunsford: https://www.clevelandfed.org/publications/working-paper/wp-2003r-advance-layoff-notices-and-aggregate-job-loss
- Signalbase, vendor study, 2026: https://www.trysignalbase.com/article/is-the-fundraising-signal-still-useful-in-2026
- Ghost job surveys, 2025: https://www.cpapracticeadvisor.com/2025/11/12/ghost-jobs-up-to-1-in-3-job-listings-dont-result-in-hires/173044/

## Work like yours

If the company's `automation_stance` names a replaced role that matches your work, the card and the company page show a warning. Your work comes from your kinds of work and your titles: engineering matches software engineering and QA testing, design matches design, and a title such as "Technical Writer" matches writing. The warning says whether the company replaces its own staff or sells a product that replaces them. It never changes a score.

## New this week

A role first seen in the last 7 days is new. Applications in a role's first week reach an interview more often, so the match page marks these roles "New this week", and the company page shows "New this week, posted 2 days ago". Older roles show their age, such as "posted 40 days ago". The age comes from `first_seen`, the posting date the board gives. The code is `ageText()` and `isNew()` in `web/timing.js`. The tracker's "first week" group uses the same 7 days.

## Ask first

Each open role that fits you on the company page says "Ask first": ask someone you know at the company for a referral, then apply. It links to the plan, which has the referral note. The tracker's alert for an open role puts the same two steps in order ([tracker.md](tracker.md#ask-first)).

## The hiring manager's title

Each role that fits you also has a "Find the hiring manager's title" button. It reads the posting the same way as the keyword check (only the role id is sent) and finds the "reports to" line with `reportsTo()` in `web/timing.js`:

- It reads "reports to", "report directly to", "reporting to" and a "Reports To:" heading.
- It keeps the title only, such as "VP of Product" or "Director, Clinical Operations". A phrase with no title word, such as a person's name, is dropped, so "Jane Doe, our CTO" gives "CTO".
- The page shows the title and a LinkedIn people search for it at the company. You run the search. No code fetches LinkedIn, and the page never names a person.

When the posting names no manager, the page says so.

## The stage check

The match page adds a note under a fitting role in two cases:

- **A big step up.** The role is two levels above every recent title in your profile, or it is your first director, head-of or VP title. One level up is a normal move, and staff and lead count as one level.
- **A senior role at a well-funded company.** The role is director, head-of or VP, and the company raised at least $50M in the last 12 months (SEC Form D, from the growth data). Such companies often hire people who held the title at a similar size.

**The size of your past company.** A title reads lower at a larger company. A chief product officer at 12 people often did the work of a lead or staff product manager. In the profile, enter about how many people worked where you held your top title:

| People | Your top title counts as |
|---|---|
| Under 20 | two levels down: a chief or VP title counts as lead or staff |
| 20 to 199 | one level down: a chief or VP title counts as director |
| 200 or more, or blank | the title as it reads |

The note then names the size: "This director or head of role is above the level your top title reads as (lead or manager), because you held it at a company of 12 people."

The note suggests asking about the scope first, or leading with a role one level down. It never changes a score or hides a role. The code is `stageNote()` in `web/followup.js`.

## Keyword check

Each open role on the company page has a "Check my resume against this role" button.

1. The page asks for `GET /v1/roles/<id>/posting`. Only the role id is sent. The Worker reads the posting from the company's job board and keeps the text for 6 hours. It stores nothing about the person.
2. The browser scores the resume against the posting with [`@pranavraut033/ats-checker`](https://github.com/Pranavraut033/ats-checker) 2.0.0 (MIT), pinned in `web/vendor/ats-checker/` and called only through `web/keywords.js`. The resume never leaves the browser.
3. The page shows the keyword match: the share of the posting's keywords found in the resume, with the matched and missing keywords. Each missing keyword has an "Add to my skills" link.
4. A second line shows the library's overall score. It also takes points off for missing resume sections and format. Notes about contact lines are left out, because Lodelock removes them on purpose.

The page calls it a keyword match. No ATS (applicant tracking system) publishes how it ranks resumes, so Lodelock never claims to predict one. A posting with too little text shows "No basis for a match".

The resume text comes from the profile if you kept it there. Otherwise the page asks you to paste it, and keeps it only on the page.

## API

| Route | Returns |
|---|---|
| `GET /v1/roles?open=1&limit=&offset=` | Open roles across companies in pages of up to 5,000, each with its board's `checked_at`. The match page reads every page |
| `GET /v1/roles/history?since=YYYY-MM-DD` | Role counts by company, work and level since the date. Defaults to 12 months. |
| `GET /v1/companies/<id>/roles?open=1&live=1` | One company's roles after a live board read, its 12-month history, and the boards read |
| `GET /v1/growth?since=YYYY-MM-DD` | Fund raises and contracts since the date (default 12 months), and new roles by company: `last30` and `prior90` |
| `PUT /v1/companies/<id>/growth` | Saves up to 50 growth events. Needs a maintainer or fetcher key and a `reason`. |
| `GET /v1/roles/<id>/posting` | The posting text. 410 if the board dropped it, 501 for a board with no posting API, 502 if the board did not answer. |
