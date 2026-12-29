# The search pass: setup

The search pass is open access phase 4 ([plan-open-access.md](plan-open-access.md#phase-4-the-search-pass)). A member pays $5 in the community CRM (GoHighLevel). Lodelock then runs their AI steps on the site's key for 90 days, up to the caps in `web/costs.js` (`PASS_CAPS`: 3 resume reads, 9 plan drafts, 30 company checks).

Lodelock takes no payment, stores no card data and sends no email. The CRM does all three.

## How it works

1. **Sign in.** On `account.html` the member types their email. The Worker makes a one-time link (30 minutes, one use, only its SHA-256 kept) and posts it to `SIGNIN_WEBHOOK_URL`. A CRM workflow emails it.
2. **The link.** It opens `account.html?t=...`, which posts the token to `/api/lodelock/account/verify`. The Worker makes or finds the account, reads the pass from the CRM and sets the `lodelock_account` cookie. The cookie holds a random id and a signature, no email.
3. **The pass.** The Worker reads the contact by email from the CRM API. The pass is on when the contact has the `lodelock-pass` tag and a `lodelock_pass_until` date on or after today. The Worker keeps a copy of the date in D1 and reads it again at each sign-in and on "Check again".
4. **The caps.** Each call on a pass writes one `ai_usage` row with the account id. The cap check counts the account's rows in the 90 days that end on `pass_until`. A failed call does not count.

## Routes

| Route | What it does |
|---|---|
| `GET /api/lodelock/ai` | `{ site, pass: { enabled, signed_in, active, until, left } }` for the chooser |
| `GET /api/lodelock/account` | The signed-in account: email, pass, payment link, usage |
| `POST /api/lodelock/account/signin` | `{ email }`: sends a sign-in link. The same answer for any email |
| `POST /api/lodelock/account/verify` | `{ token }`: uses the link and sets the cookie |
| `POST /api/lodelock/account/refresh` | "Check again": reads the CRM now |
| `POST /api/lodelock/account/signout` | Clears the cookie |
| `GET /api/lodelock/account/profile` | `{ saved }`: the saved profile, or null |
| `POST /api/lodelock/account/profile` | `{ saved }`: keeps one saved profile per account, checked against `schema/saved-profile.schema.json` |
| `POST /api/lodelock/account/profile/delete` | Deletes the saved profile at once |
| `POST /api/lodelock/enrich` | `{ company }`: enrichment on the site key, for a pass holder only |

`POST /api/lodelock/profile` and `/strategy` serve pass holders when `SITE_KEY_AI` is `off`. They answer 403 with `code` `own_key`, `no_pass`, `pass_ended` or `cap`, and the pages fall back to the free version.

## The saved profile

A signed-in member can turn on "Save my profile to my account" on `account.html`. It is off by default. The browser then sends the mission, what the person wants (titles, levels, places, pay floor) and how long they can search, a few seconds after each change. It never sends the resume text, summary, skills, experience, stories or narratives, and the Worker refuses a copy that holds any of them. The table is `saved_profiles` (migration `0010`), one row per account, deleted with the account.

After a sign-in link on a device with no mission yet, `account.html` loads the saved copy by itself. On a device that has one, a button loads it, and the resume and stories there stay.

Every page but `account.html` shows a pill in its header: "Sign in", or "Signed in" with the pass days left. A site with no accounts shows nothing.

## Settings

The pass stays off until every one of these is set.

| Name | Kind | Value |
|---|---|---|
| `ANTHROPIC_API_KEY` | secret | The site's key, which serves pass holders |
| `ACCOUNT_SECRET` | secret | Any long random string. It signs the account cookie |
| `SIGNIN_WEBHOOK_URL` | secret | The CRM inbound webhook for sign-in links |
| `GHL_TOKEN` | secret | A GoHighLevel private integration token with `contacts.readonly` |
| `GHL_LOCATION_ID` | var | The GoHighLevel location id |
| `GHL_PASS_FIELD_ID` | var | The id of the `lodelock_pass_until` custom field |
| `PASS_PAGE_URL` | var | The CRM payment page. The Worker adds `?email=` |
| `ACCOUNT_PAGE` | var, optional | Where sign-in links land. Default `/lodelock/account.html` |
| `SCORED_WEBHOOK_URL` | secret, optional | The CRM inbound webhook for "Email me when it is scored". Unset, the watches wait |
| `COMPANY_PAGE` | var, optional | The company page that scored emails link to. Default `/lodelock/company.html` |
| `DAILY_WEBHOOK_URL` | secret, optional | The CRM inbound webhook that sends the daily job email. Unset, the email is off |
| `DAILY_OPT_WEBHOOK_URL` | secret, optional | The CRM inbound webhook that adds or removes the `lodelock-daily` tag |
| `SITE_ORIGIN` | var, optional | The site address for links in the daily email, such as `https://jointlc.org` |
| `DAILY_HOUR` | var, optional | The hour (UTC) the daily email goes out. Default 13 |

On jointlc.org, `GHL_TOKEN` defaults to the site's own token. `LODELOCK_GHL_TOKEN` overrides it.

A local run sets `GHL_TOKEN`, `SIGNIN_WEBHOOK_URL`, `SCORED_WEBHOOK_URL`, `DAILY_WEBHOOK_URL` and `DAILY_OPT_WEBHOOK_URL` to `off`. Then no CRM call happens, `LOCAL_PASS_UNTIL` stands in for every member's date, and the sign-in link prints in the `wrangler dev` console.

## CRM setup

1. **Custom field.** Add a contact field `lodelock_pass_until`, type date. Copy its id into `GHL_PASS_FIELD_ID`.
2. **Product and payment page.** One product, "Lodelock search pass", at $5.46, so $5.00 is left after the Stripe fee (2.9% + $0.30). Charge through Stripe. The price holds the fee, so the page shows no fee line. Let the page fill the email from `?email=`. Set the page URL as `PASS_PAGE_URL`.
3. **Payment workflow.** Trigger: payment received for the product. The CRM's If/else cannot compare a date with today, so the tag `lodelock-pass` marks a running pass.
   - Tag on and a date set: add 90 days to `lodelock_pass_until`, so a renewal does not cut days.
   - Otherwise: set `lodelock_pass_until` to today + 90 and add the tag.
3b. **Pass end workflow.** Trigger: custom date reminder on `lodelock_pass_until`, one day after. Action: remove the tag `lodelock-pass`. The date stays on the contact.
4. **Sign-in workflow.** Trigger: the inbound webhook at `SIGNIN_WEBHOOK_URL`. The Worker posts `{ event: "lodelock-signin", email, link, expires_minutes: 30, tags: ["lc-lodelock-signin"] }`. Send the email only to an existing contact with the `lc-intent-lodelock` tag, so the form cannot email strangers. The email holds the link and says it works once, for 30 minutes. Do not save the link on the contact.
5. **Scored company workflow.** Trigger: the inbound webhook at `SCORED_WEBHOOK_URL`. The Worker posts `{ event: "lodelock-scored", email, company, link, tags: ["lc-lodelock-scored"] }` when a maintainer reviews a company that a member asked about. Send the email only to an existing contact with the `lc-intent-lodelock` tag. The email names the company and links to its page. See [database.md](database.md#intake).
6. **Daily email opt-in workflow.** Trigger: the inbound webhook at `DAILY_OPT_WEBHOOK_URL`. The Worker posts `{ event: "lodelock-daily-on" or "lodelock-daily-off", email, tags: ["lodelock-daily"] }`. Branch on the event: add or remove the `lodelock-daily` tag on an existing contact with the `lc-intent-lodelock` tag.
7. **Daily email workflow.** Trigger: the inbound webhook at `DAILY_WEBHOOK_URL`. The Worker posts `{ event: "lodelock-daily", email, subject, html, text, count, tags: ["lodelock-daily"] }`. Send `html` with `subject` only to a contact with the `lodelock-daily` tag who has not unsubscribed. The CRM adds the unsubscribe link. Each post runs a premium trigger, so it costs money per email.
8. **Token.** Create a private integration with `contacts.readonly`. Before launch, check one contact by hand with `GET https://services.leadconnectorhq.com/contacts/search/duplicate?locationId=...&email=...` and the `Version: 2021-07-28` header. Lodelock expects `contact.tags` and `contact.customFields[{ id, value }]` in the answer. Tests use a fake CRM, so this answer is not yet checked against the live API.

### Payment workflow tests

Run these before the payment workflow goes live, and again after any change to it. They spend no money.

- **Test page.** A copy of the payment page with Payment Mode set to Test. Stripe test mode takes the card `4242 4242 4242 4242`, any future date, any CVC.
- **Test contacts.** Use `@example.com` addresses only. Delete them and the test page when the run ends.
- **Today.** The CRM counts days in the account's time zone. An expected date may differ by one day from a UTC date.

| # | Before the payment | Payment | After the payment |
|---|---|---|---|
| P1 | No contact for the email | Pass, test card | A contact exists with the tag `lodelock-pass`, and `lodelock_pass_until` is today + 90 |
| P2 | Tag on, `lodelock_pass_until` is today + 30 | Pass, test card | `lodelock_pass_until` is today + 120, so the renewal keeps the 30 days left |
| P3 | Tag off, `lodelock_pass_until` is today − 10 (an ended pass) | Pass, test card | The tag is back on, and `lodelock_pass_until` is today + 90, not today + 80 |
| P4 | Contact with no tag and no date | Another product, test card | No `lodelock-pass` tag, and `lodelock_pass_until` stays empty |
| P5 | Contact with no tag and no date | Pass, declined card `4000 0000 0000 0002` | No tag and no date, because no payment went through |
| P6 | After P1, with the token set | None | The contact read in step 8 returns the tag, and `fieldDate` of the field value gives the same date as the contact page |
| P7 | Tag on, `lodelock_pass_until` is today | None, wait one day | The pass end workflow removes the tag the next day, and the date stays |

Each run checks the workflow's execution log too: one run per payment in P1 to P3, and none in P4 and P5.

The reminder runs once a day. If a member pays on the day after the end, before the reminder runs, the renewal adds 90 days to the old date. That member gets 89 days, not 90.

## The daily job email

Built in phase 3 of [plan-launch-jointlc.md](plan-launch-jointlc.md). `worker/daily.js` holds it.

1. **Turn it on.** On the account page, "Email me new roles that fit" needs the saved profile with at least one title. The Worker posts `lodelock-daily-on`, then sets `daily_on`. Turning it off, or deleting the saved profile, posts `lodelock-daily-off`.
2. **Once a day.** On the hour `DAILY_HOUR`, the cron reads the open roles first seen in the last 14 days. For each account it scores the roles with `roleFit` from `web/fit.js` and each company with `matchCompany` from `web/match.js`. No Claude call.
3. **What goes out.** Roles that fit or come close to the titles, at most 15. Title fits come first, then scored companies, then the higher mission score, then the newest role. One company fills at most 3 places. A company ruled out by a dealbreaker is left out. Each role links to its board and its company page.
4. **Once per role.** `daily_sent` keeps each role an account got for 60 days. A day with no new role sends nothing. A failed post leaves the day open, so the next hour tries again.

The email holds roles, companies and mission scores. It holds no resume, stories or answers.

## Still open

- A contact who unsubscribes in the CRM keeps `daily_on`, so the Worker still posts the email and the trigger still costs money. The workflow drops the send.

- The refund rule.
- Sales tax on the pass. Some states tax digital services.
