# How the match works

The match step reads a [mission file](mission-file.md) and the registry, then ranks every company. The code is `web/match.js`. The page is `web/match.html`.

## Score

Each of the fourteen signals gets a fit:

| Fit | Points |
|---|---|
| Fits | +2 |
| Partly fits | +1 |
| Neutral | 0 |
| Concern | -1 |
| Does not fit | -2 |
| No evidence | 0 |

Each signal's points are multiplied by its weight from the mission file (0 to 3) and by its confidence. Confidence is the lower of two caps: the status (`verified` 1, `claimed` and `extracted` 0.5) and the best source kind (`primary` and `company` 1, `secondary` 0.5, `leader` 0.35, `inferred` 0.2). A stale signal counts half again. See [signals.md](signals.md#source-kinds). The score is the total divided by the best possible total, from -100 to 100.

A signal with no evidence scores zero but still counts in the best possible total. A company that publishes less ranks lower. This is on purpose, because a job seeker cannot rely on what nobody can check.

Ties break on the number of signals with evidence, then on the name.

## Fit rules

The fit for each signal comes from its tags (see [signals.md](signals.md)) and the stance in the mission file. For example:

- **Ownership:** the owner type with control is on the trust list, so it fits. It is on the wary list, so it does not fit. A trusted owner type holds a stake without control, so it partly fits.
- **Founder control:** founder voting control fits if the person sees founders as a guard, and does not fit if they see a risk.
- **Layoffs:** only events from the last 3 years count. Events at a related entity, marked with `entity`, are shown but not scored. If nobody found a layoff, the signal fits, at half confidence when the search found nothing at all.
- **Founder mission:** three or more of `states_purpose`, `long_term_intent`, `people_commitment` and `customer_funded` fit, one or two partly fit. `exit_focus` does not fit when investor pressure matters to the person (weight 2 or more), and is a concern otherwise. The five completeness tags show on the company page and do not score.
- **People and automation:** the worst place decides. Inside the company, two or more replace tags do not fit when the person answered "avoid it" or layoffs matter to them, and are a concern otherwise. A product that replaces people does not fit for "avoid it", is a concern for "only with a person in charge", and is neutral otherwise. A company that only helps people fits.
- **Customer record:** a fine, settlement or regulator warning is a concern. Recalls alone are neutral. No action found fits.

## Dealbreakers

A dealbreaker moves a company to the "ruled out" list and says why:

| Dealbreaker | Rule |
|---|---|
| Cut 10% or more of its staff in the last 3 years | Any scored layoff event in the last 3 years with a share of 0.10 or more |
| Paid a regulator penalty in the last 3 years | `customer_outcomes` has the `penalty` tag and a source published in the last 3 years |
| Has an activist investor on its board | `market_pressure` has the `activist_on_board` tag |
| Publishes too little to check | Someone looked for the first 12 signals and found no evidence for 6 or more. A signal nobody has checked yet does not count. |

## Evidence depth and the company page

Each card shows the company's evidence depth (full, partial, light) and an "Unreviewed" label when no maintainer has checked it. A checkbox hides companies with light evidence.

A company with no evidence at all has no score, so it never ranks. It appears in a closed "Not checked yet" list below the ranking. With a profile, that list puts the best hiring fit first, and the hiring filters apply to it. Pick a company there to enrich next.

Each card links to the company page, `web/company.html?id=<id>`. It shows, in order: layoff history for the last 3 years with every place searched, people and automation (product and inside, with roles helped and replaced, and any softening statement), founder mission, the other governance signals, evidence waiting for review, and roles.

## What the match does not do yet

- It does not compare the person's roles with each company's work. The registry has no industry or job data yet.
- It treats every fine the same. An $18,000 fine and a $25 million fine are both a concern. Open the evidence to see the size.
