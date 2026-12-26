# Mission file

The mission step writes a mission file. The match step (phase 3) reads it. The schema is `schema/mission.schema.json`, and `web/mission.js` builds it.

## Where the mission comes from

- **From "Where would you sit?"** At jointlc.org/lodelock/, the page shares an origin with jointlc.org/sit/. It reads the map that `/sit/` keeps in `localStorage` under `tlc_sit`, then asks the person to pick up to three roles.
- **From the person's own words.** On any other site, the page asks three optional questions: the work, who it serves and the problem it solves.
- **From an earlier mission file.** "Open a mission file" loads a saved file to review or change.

Lodelock reads `tlc_sit` but never writes to it. Nothing leaves the browser. The page keeps its draft under `lodelock_draft` and the last mission under `lodelock_mission`.

## The ten questions

Each answer sets weights for the fourteen registry signals in `docs/signals.md`. A weight is 0 (ignore), 1 (note), 2 (matters) or 3 (matters a lot). A signal no question touches keeps weight 1. Some answers also set a stance, which says which way a signal should point.

| Question | Signals it sets |
|---|---|
| If the company has a hard year, what do you expect it to do? | `layoffs` |
| Which owners do you trust to protect a mission? | `ownership` (prefer list) |
| Which owners make you wary? | `ownership` (avoid list) |
| How much should outside investors shape the company? | `market_pressure`, `governance_fortress` |
| Should the law protect the mission, or are good leaders enough? | `legal_purpose`, `mission_guardian`, `b_corp`, `director_oath` |
| A founder who holds most of the votes is... | `founder_control` |
| Should the company earn money only when its customers do well? | `mission_drive` |
| When the company makes a profit, what should it do with it? | `capital_allocation` |
| How much does the company's record with customers and regulators matter? | `customer_outcomes` |
| How much do you trust a founder's own words? | `founder_mission` |
| How do you feel about a company that replaces people's jobs with AI? | `automation_stance` (stance: avoid, accept with a person in charge, no view) |
| Rule a company out if it... | `dealbreakers` |

If an owner type is on both lists, the trust list wins.

## Example

```json
{
  "format": "lodelock-mission/1",
  "created": "2026-12-24",
  "source": "sit",
  "persona": "You make messy systems legible for the people who have to run them.",
  "roles": [{ "title": "Fractional data lead for clinics", "buyer": "Operations heads at independent primary care clinics", "problem": "...", "offer": "...", "circles": ["love", "good", "needs", "paid"] }],
  "own_words": {},
  "answers": { "hard_year": ["keep_everyone"], "owners_trust": ["foundation", "employees"] },
  "weights": { "layoffs": 3, "ownership": 3, "legal_purpose": 1 },
  "stances": { "layoffs": "avoid" },
  "ownership": { "prefer": ["foundation", "employees"], "avoid": [] },
  "dealbreakers": ["big_layoff_3y"]
}
```

The example is shortened. A real file lists all fourteen weights. A file made before 0.2 has twelve, and the two new signals default to weight 1.

## Try it locally

```
npm run serve
```

Then open http://localhost:5190/. Add `?demo=sit` to load a sample `/sit/` map.
