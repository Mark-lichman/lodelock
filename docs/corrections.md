# Corrections

A wrong claim can harm a real company and mislead a job seeker. Anyone can ask for a correction, including the company itself.

## How to ask

- **Open an issue** with the "Correct a claim" form. Name the company, the signal, what is wrong and a source that shows it.
- **Or open a pull request** that changes the company file. Follow [CONTRIBUTING.md](../CONTRIBUTING.md). Once the database is live, a maintainer applies the merged change to it, and the nightly copy confirms it.
- **Or email** the maintainer listed on the GitHub profile, if you cannot post in public. The maintainer opens the issue for you without your name.

## Check a headquarters

A company added by the scout has the country `XX` until someone confirms where it is based. Its page shows "Headquarters not confirmed".

- **Open registries:** the review scripts read the open records of New York, Colorado, Oregon and Texas. The list is in `web/registries.js`.
- **Blocked registries:** California and Delaware block automated reads. Lodelock never gets around a block, so a person checks them by hand. The company page links both searches.
- **Your part:** if you find the company, send a correction with "Headquarters country" and a link to the record. The page's link fills in the form.
- **The maintainer's part:** read the record, set the country with a PUT, then approve the company with `node scripts/review.mjs approve`.

## What happens next

1. A maintainer replies within 7 days.
2. If the request includes a source, the maintainer reads it. A primary source (a filing, charter or regulator record) settles most requests.
3. If the claim is wrong, the maintainer fixes it in the database (`PUT /api/lodelock/v1/companies/<id>`, with the issue link as the reason), adds the source and notes the fix in the [corrections log](#corrections-log). The API shows the fix at once, and the nightly copy brings it to git. See [database.md](database.md).
4. If the claim is right, the maintainer explains why and links the source. The issue stays open for 7 days for a reply.
5. If the evidence conflicts, the signal becomes `claimed`, the summary describes both sides, and the open question goes in `open_questions`.

## Rules

- A company's own statement can confirm a fact about itself, such as its legal form. It cannot remove a public record, such as a WARN notice or a regulator penalty.
- Lodelock reports facts in neutral words. It never calls a company good or bad. See [signals.md](signals.md).
- Nobody can pay to change or remove a claim.
- A removal request for a person named in the evidence hides the evidence and clears the name and quote. The change log keeps the reason, not the removed text.
- A correction that is urgent, such as a claim that names a private person or exposes personal data, is fixed first and explained after.

## Corrections log

| Date | Company | Signal | What changed | Issue |
|---|---|---|---|---|
| 2026-12-24 | Lemonade | `customer_outcomes` | Fixed the case of a Texas insurance order URL | #2 |
| 2026-12-24 | Mozilla | `layoffs` | A 2024 layoff was at the Mozilla Foundation, not the Corporation, so it no longer counts | #4 |
