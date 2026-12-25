# How the match works

The match step reads a [mission file](mission-file.md) and the registry, then ranks every company. The code is `web/match.js`. The page is `web/match.html`.

## Score

Each of the twelve signals gets a fit:

| Fit | Points |
|---|---|
| Fits | +2 |
| Partly fits | +1 |
| Neutral | 0 |
| Concern | -1 |
| Does not fit | -2 |
| No evidence | 0 |

Each signal's points are multiplied by its weight from the mission file (0 to 3). `claimed` evidence counts half, because only secondary sources back it. The score is the total divided by the best possible total, from -100 to 100.

A signal with no evidence scores zero but still counts in the best possible total. A company that publishes less ranks lower. This is on purpose, because a job seeker cannot rely on what nobody can check.

Ties break on the number of signals with evidence, then on the name.

## Fit rules

The fit for each signal comes from its tags (see [signals.md](signals.md)) and the stance in the mission file. For example:

- **Ownership:** the owner type with control is on the trust list, so it fits. It is on the wary list, so it does not fit. A trusted owner type holds a stake without control, so it partly fits.
- **Founder control:** founder voting control fits if the person sees founders as a guard, and does not fit if they see a risk.
- **Layoffs:** only events from the last 3 years count. Events at a related entity, marked with `entity`, are shown but not scored. If nobody found a layoff, the signal fits, at half confidence when the search found nothing at all.
- **Customer record:** a fine, settlement or regulator warning is a concern. Recalls alone are neutral. No action found fits.

## Dealbreakers

A dealbreaker moves a company to the "ruled out" list and says why:

| Dealbreaker | Rule |
|---|---|
| Cut 10% or more of its staff in the last 3 years | Any scored layoff event in the last 3 years with a share of 0.10 or more |
| Paid a regulator penalty in the last 3 years | `customer_outcomes` has the `penalty` tag and a source published in the last 3 years |
| Has an activist investor on its board | `market_pressure` has the `activist_on_board` tag |
| Publishes too little to check | Evidence for fewer than 6 of the 12 signals |

## What the match does not do yet

- It does not compare the person's roles with each company's work. The registry has no industry or job data yet.
- It treats every fine the same. An $18,000 fine and a $25 million fine are both a concern. Open the evidence to see the size.
