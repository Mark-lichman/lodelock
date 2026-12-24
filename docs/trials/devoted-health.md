# Trial run: Devoted Health

Date: 2026-12-24. File: [registry/devoted-health.yaml](../../registry/devoted-health.yaml).

The trial tested whether the schema and the status rules work on a real company. Devoted Health is a good test because the book names it, but it is private and publishes little about its governance.

## Results

| Signal | Value | Status |
|---|---|---|
| `legal_purpose` | not found | unknown |
| `ownership` | venture-backed private company | verified |
| `founder_control` | founders lead the company | claimed |
| `mission_guardian` | not found | unknown |
| `governance_fortress` | not found | unknown |
| `mission_drive` | present | claimed |
| `market_pressure` | private, venture investors | verified |
| `layoffs` | one event, about 120 people (5%), May 2025 | claimed |
| `customer_outcomes` | one CMS penalty of $18,668, May 2026 | verified |

Three signals have no entry yet: `b_corp`, `capital_allocation` and `director_oath`.

## What a job seeker learns

- Devoted's mission protection rests on its business model (mission drive), not on its legal structure. No public record shows a benefit charter, a mission guardian or a takeover defense.
- Venture investors own much of the company, so a sale or a listing is likely in time. That moment tests whether the mission survives.
- The one known layoff was small. The one regulator penalty was small and came from a data sync error.

## What the trial taught us

1. **"Not found" needs its own status.** Most governance facts for a private company are not public. The `unknown` status with a `searched` list records the search, so the next contributor does not repeat it.
2. **Book terms describe different kinds of protection.** Devoted shows mission drive without any legal protection. The guide keeps the two as separate signals so a seeker can weigh them.
3. **Some news sites refuse automated reads.** Endpoints News and Becker's both refused. The layoff stays `claimed` until a person reads the articles.
4. **Regulators are the best primary source for customer outcomes.** The CMS penalty letter was public, specific and dated.
5. **Each private company needs a manual records request.** A Delaware certificate of incorporation costs a fee and needs a person. Phase 4 automation cannot replace this step.

## Next steps for this file

- Order the Delaware certificate of incorporation for Devoted Health, Inc.
- Read the two layoff articles, then mark the event `verified` if a company statement is quoted.
- Check the Massachusetts and Florida WARN notice lists.
- Add the CMS star ratings for each contract.
- Check the book's own words on Devoted.
