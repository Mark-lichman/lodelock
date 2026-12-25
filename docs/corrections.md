# Corrections

A wrong claim can harm a real company and mislead a job seeker. Anyone can ask for a correction, including the company itself.

## How to ask

- **Open an issue** with the "Correct a claim" form. Name the company, the signal, what is wrong and a source that shows it.
- **Or open a pull request** that changes the company file. Follow [CONTRIBUTING.md](../CONTRIBUTING.md).
- **Or email** the maintainer listed on the GitHub profile, if you cannot post in public. The maintainer opens the issue for you without your name.

## What happens next

1. A maintainer replies within 7 days.
2. If the request includes a source, the maintainer reads it. A primary source (a filing, charter or regulator record) settles most requests.
3. If the claim is wrong, the maintainer fixes it, adds the source and notes the fix in the [corrections log](#corrections-log). The fix goes live at jointlc.org/lodelock/ with the next release.
4. If the claim is right, the maintainer explains why and links the source. The issue stays open for 7 days for a reply.
5. If the evidence conflicts, the signal becomes `claimed`, the summary describes both sides, and the open question goes in `open_questions`.

## Rules

- A company's own statement can confirm a fact about itself, such as its legal form. It cannot remove a public record, such as a WARN notice or a regulator penalty.
- Lodelock reports facts in neutral words. It never calls a company good or bad. See [signals.md](signals.md).
- Nobody can pay to change or remove a claim.
- A correction that is urgent, such as a claim that names a private person or exposes personal data, is fixed first and explained after.

## Corrections log

| Date | Company | Signal | What changed | Issue |
|---|---|---|---|---|
| 2026-12-24 | Lemonade | `customer_outcomes` | Fixed the case of a Texas insurance order URL | #2 |
| 2026-12-24 | Mozilla | `layoffs` | A 2024 layoff was at the Mozilla Foundation, not the Corporation, so it no longer counts | #4 |
