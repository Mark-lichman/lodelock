# Weekly evidence update

Every Monday a GitHub Actions job (`.github/workflows/weekly-update.yml`) checks public sources for news about each company since its `last_reviewed` date. If it finds anything, it opens a pull request with a report in `docs/updates/<date>.md`.

The job never changes a claim. A lead is a filing or a notice that a person reads before changing a company file. The only change the job makes to company files is the stale mark.

## Sources

| Source | What it looks for | Company field it needs |
|---|---|---|
| SEC EDGAR (the SEC's public filing database) | New 10-K, 20-F, proxy (DEF 14A), S-1 and Schedule 13D filings. 8-K items 2.05 (exit costs, often a layoff), 3.03, 5.01, 5.02 and 5.03 | `identifiers.sec_cik` |
| B Lab directory | The company page is gone, or no longer shows a "Certified Since" date | `identifiers.b_lab_slug` |
| Texas WARN notices (advance layoff notices that employers file with the state) | New notices whose employer name contains one of the company's names as a whole word | `identifiers.warn_names`, or the company name |

To add a WARN state, add an entry to `SOURCES` in `scripts/update/warn.mjs`.

## Stale signals

A signal is stale when its newest source was read more than 365 days ago. The job adds `stale_since: <date>` to that signal. The match counts a stale signal at half weight and shows "stale since" in the evidence.

To clear the mark, recheck the signal and update the `accessed` date on its sources. The next weekly run removes `stale_since`.

## With the database

If the repository has the variable `LODELOCK_API` and the secret `LODELOCK_FETCHER_KEY`, the job reads companies from the database and sends stale marks to it through the API. The marks then reach git with the nightly copy. The pull request holds only the report. See [database.md](database.md).

## Setup

1. In the repository settings, under **Actions > General**, turn on "Allow GitHub Actions to create and approve pull requests".
2. Under **Secrets and variables > Actions > Variables**, add `SEC_USER_AGENT`. Use a name and a contact email, for example `Lodelock registry bot ops@example.org`. The SEC asks every client to send one. Without it, the job skips EDGAR.

Pull requests opened by the job's own token do not start the `validate` workflow. The job runs `npm run validate` itself before it opens the pull request.

## Run it locally

```
SEC_USER_AGENT="Your Name you@example.org" node scripts/update.mjs --dry-run
```

`--dry-run` prints the report and changes no files. `--only=<id>` checks one company.

## Known limits

- **B Lab** blocks automated requests behind a bot filter. Lodelock does not disguise its client, so a blocked check appears as a note with the page link to check by hand.
- **WARN** covers Texas only. Name matching can return a different employer with the same name. Each notice is a lead, not a finding.
- **EDGAR** covers only companies that file with the SEC.
